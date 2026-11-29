// G-JS: JavaScript budgets per page. Owner-controlled (whitepaper §2.4, §6.1, R-NFR-02, R-ASC-09;
// ADR-0010).
//
//   node gates/scripts/js-budget.ts      writes $GATE_RESULT
//
// For every page in dist/, the gate finds all the JavaScript the page can load: external and
// inline scripts, module and script preloads, Astro island URLs, event handler attributes and
// javascript: links, and every module those scripts import, statically or dynamically. It
// measures them gzipped with size-limit and compares the total with the budgets of the page's
// type in gates/size-limit.json, read from gates/thresholds.json. A script it can't measure (from
// another origin, missing from dist/, or a data: URL) fails the gate.

import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, matchesGlob } from 'node:path';
import { fileURLToPath } from 'node:url';
import filePlugin from '@size-limit/file';
import sizeLimit from 'size-limit';
import ts from 'typescript';
import { findRoutes, pageRoutes, type Route } from './routes.ts';
import { limit, meets, readThresholds, type Thresholds } from './thresholds.ts';

export const SIZE_LIMIT_CONFIG = 'gates/size-limit.json';

export interface PageType {
  type: string;
  routes: string[];
  limits: string[];
  alsoCount?: string[];
}

export interface BudgetConfig {
  pages: PageType[];
  otherPages: { limits: string[] };
}

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isTextList = (v: unknown, allowEmpty = false): v is string[] =>
  Array.isArray(v) &&
  (allowEmpty || v.length > 0) &&
  v.every((x) => typeof x === 'string' && x !== '');

function unknownKeys(where: string, data: Data, allowed: string[]): string[] {
  return Object.keys(data)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${where} has an unknown key "${key}".`);
}

function limitProblems(where: string, limits: string[], thresholds: Thresholds): string[] {
  return limits.flatMap((id) => {
    try {
      limit(thresholds, id);
      return [];
    } catch (err) {
      return [`${where}: ${err instanceof Error ? err.message.split('\n- ').pop() : String(err)}`];
    }
  });
}

function pageTypeProblems(entry: unknown, thresholds: Thresholds): string[] {
  if (!isObject(entry) || typeof entry.type !== 'string' || entry.type === '') {
    return ['every page type needs an object with a "type" name.'];
  }
  const at = `page type "${entry.type}"`;
  const problems = unknownKeys(at, entry, ['type', 'routes', 'limits', 'alsoCount']);
  if (!isTextList(entry.routes)) problems.push(`${at}: "routes" must be a non-empty list of text.`);
  else {
    for (const route of entry.routes.filter((r) => !r.startsWith('/'))) {
      problems.push(`${at}: route "${route}" must start with "/".`);
    }
  }
  if (!isTextList(entry.limits)) problems.push(`${at}: "limits" must be a non-empty list of text.`);
  else problems.push(...limitProblems(at, entry.limits, thresholds));
  if (entry.alsoCount !== undefined && !isTextList(entry.alsoCount, true)) {
    problems.push(`${at}: "alsoCount" must be a list of text.`);
  }
  return problems;
}

function otherPagesProblems(other: unknown, thresholds: Thresholds): string[] {
  if (!isObject(other) || !isTextList(other.limits)) {
    return ['"otherPages" must be an object with "limits", a non-empty list of text.'];
  }
  return [
    ...unknownKeys('"otherPages"', other, ['limits']),
    ...limitProblems('"otherPages"', other.limits, thresholds),
  ];
}

/** Parses gates/size-limit.json. Every limit it names must be in thresholds.json. */
export function parseBudgetConfig(text: string, thresholds: Thresholds): BudgetConfig {
  const fail = (problems: string[]) =>
    new Error(`${SIZE_LIMIT_CONFIG}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw fail([`the file is not valid JSON (${String(err)}).`]);
  }
  if (!isObject(data)) throw fail(['the file must hold a JSON object.']);
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const problems = [
    ...unknownKeys('the file', data, ['$comment', 'pages', 'otherPages']),
    ...(Array.isArray(data.pages) ? [] : ['"pages" must be a list of page types.']),
    ...pages.flatMap((entry) => pageTypeProblems(entry, thresholds)),
    ...otherPagesProblems(data.otherPages, thresholds),
  ];
  if (problems.length > 0) throw fail(problems);
  return data as unknown as BudgetConfig;
}

/** Whether an address matches a route pattern, where * is exactly one path segment. */
export function routeMatches(pattern: string, url: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  return new RegExp(`^${source}$`).test(url);
}

export interface PageBudget {
  type: string;
  limits: string[];
  alsoCount: string[];
}

/** The first page type whose routes match the address, or "other pages". */
export function pageTypeOf(config: BudgetConfig, url: string): PageBudget {
  const found = config.pages.find((p) => p.routes.some((r) => routeMatches(r, url)));
  if (!found) return { type: 'other pages', limits: config.otherPages.limits, alsoCount: [] };
  return { type: found.type, limits: found.limits, alsoCount: found.alsoCount ?? [] };
}

/** The page types no page in dist/ belongs to yet, with their routes. */
export function skippedTypes(config: BudgetConfig, urls: string[]): string[] {
  return config.pages
    .filter((p) => !urls.some((url) => pageTypeOf(config, url).type === p.type))
    .map((p) => `${p.type} (${p.routes.join(', ')})`);
}

// ---------------------------------------------------------------------------------------------
// Reading HTML. Only what decides which code a page loads: start tags, their attributes, the text
// of scripts, and comments and raw-text elements, whose contents are never tags.

/** Elements whose contents are text, never tags. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes']);
/** Script types that hold data, not code a browser runs. */
const DATA_TYPE = /json|^importmap$|^speculationrules$/;
const ISLAND_URLS = ['component-url', 'renderer-url', 'before-hydration-url'];

export interface PageScripts {
  /** Addresses of scripts the page loads, as written. */
  urls: string[];
  /** The text of inline scripts and handlers. */
  inline: string[];
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
function decodeEntity(whole: string, ref: string): string {
  if (ref[0] !== '#') return ENTITIES[ref.toLowerCase()] ?? whole;
  const hex = ref[1] === 'x' || ref[1] === 'X';
  const code = hex ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}
const decodeEntities = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, decodeEntity);

/**
 * One attribute, or the end of the tag. As in browsers, any character but white space, "/" and
 * ">" can start a name, so the pattern never gets stuck. Group 5 is the tag's closing ">".
 */
const ATTRIBUTE = /\s*(?:([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?|\/|(>))/y;

/** Reads a start tag's attributes from `from` (just after its name). Returns them and the end. */
function readAttributes(html: string, from: number): { attrs: Map<string, string>; end: number } {
  const attrs = new Map<string, string>();
  const pattern = new RegExp(ATTRIBUTE);
  pattern.lastIndex = from;
  let m = pattern.exec(html);
  while (m && m[5] === undefined) {
    const name = m[1]?.toLowerCase();
    // The first of two attributes with one name wins, as in browsers.
    if (name && !attrs.has(name)) attrs.set(name, decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''));
    m = pattern.exec(html);
  }
  return { attrs, end: m ? pattern.lastIndex : html.length };
}

function indexOfIgnoringCase(html: string, needle: string, from: number): number {
  const at = html.toLowerCase().indexOf(needle, from);
  return at === -1 ? html.length : at;
}

function isCode(attrs: Map<string, string>): boolean {
  return !DATA_TYPE.test((attrs.get('type') ?? '').trim().toLowerCase());
}

/** Code held in attributes: event handlers and javascript: links. */
function inlineInAttributes(attrs: Map<string, string>): string[] {
  const code = [...attrs]
    .filter(([attr, value]) => attr.startsWith('on') && value.trim() !== '')
    .map(([, value]) => value);
  const href = attrs.get('href')?.trim() ?? '';
  if (href.toLowerCase().startsWith('javascript:')) code.push(href.slice('javascript:'.length));
  return code;
}

/** Scripts a start tag loads: module and script preloads, and Astro island modules. */
function urlsInTag(name: string, attrs: Map<string, string>): string[] {
  if (name === 'astro-island') {
    return ISLAND_URLS.map((attr) => attrs.get(attr) ?? '').filter((url) => url !== '');
  }
  if (name !== 'link') return [];
  const rel = (attrs.get('rel') ?? '').toLowerCase().split(/\s+/);
  const asScript = (attrs.get('as') ?? '').toLowerCase() === 'script';
  const loads = rel.includes('modulepreload') || (rel.includes('preload') && asScript);
  const href = attrs.get('href') ?? '';
  return loads && href !== '' ? [href] : [];
}

/** Every script a page can run, from its HTML. */
export function scriptsOf(html: string): PageScripts {
  const out: PageScripts = { urls: [], inline: [] };
  const TAG = /<!--|<([a-zA-Z][^\s/>]*)/g;
  let m = TAG.exec(html);
  while (m) {
    if (m[0] === '<!--') {
      const close = html.indexOf('-->', TAG.lastIndex);
      TAG.lastIndex = close === -1 ? html.length : close + 3;
    } else {
      TAG.lastIndex = readTag(html, (m[1] ?? '').toLowerCase(), TAG.lastIndex, out);
    }
    m = TAG.exec(html);
  }
  return out;
}

/** Reads one element's start tag, and its text if it is a raw-text element. Returns where to go on. */
function readTag(html: string, name: string, from: number, out: PageScripts): number {
  const { attrs, end } = readAttributes(html, from);
  out.inline.push(...inlineInAttributes(attrs));
  out.urls.push(...urlsInTag(name, attrs));
  if (!RAW_TEXT.has(name)) return end;
  const close = indexOfIgnoringCase(html, `</${name}`, end);
  if (name === 'script' && isCode(attrs)) {
    const src = attrs.get('src');
    if (src !== undefined) out.urls.push(src);
    else if (html.slice(end, close).trim() !== '') out.inline.push(html.slice(end, close));
  }
  return close;
}

/** The modules a script imports, statically or dynamically, as written. */
export function importsOf(js: string): string[] {
  return ts.preProcessFile(js, true, true).importedFiles.map((f) => f.fileName);
}

export type Resolved = { file: string } | { problem: string };

const ORIGIN = 'http://site.invalid';

/** The file in dist/ that an address, written in the page or module at `from`, points to. */
export function resolveScript(dist: string, from: string, ref: string): Resolved {
  const trimmed = ref.trim();
  if (/^data:/i.test(trimmed))
    return { problem: 'loads a data: URL script, which G-JS cannot measure.' };
  if (!/^[./]/.test(trimmed) && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return { problem: `imports "${trimmed}", which is not an address in dist/.` };
  }
  const url = new URL(trimmed, `${ORIGIN}${from}`);
  if (url.origin !== ORIGIN) {
    return {
      problem: `loads ${trimmed} from another origin. Scripts must come from this site (R-NFR-06).`,
    };
  }
  const file = decodeURIComponent(url.pathname).slice(1);
  if (!statSync(join(dist, file), { throwIfNoEntry: false })?.isFile()) {
    return { problem: `loads ${url.pathname}, which is not in dist/.` };
  }
  return { file };
}

export interface PageJs {
  /** Files in dist/ the page loads, sorted. */
  files: string[];
  inline: string[];
  problems: string[];
}

/** All the JavaScript a page can load: its scripts and every module they import. */
export function pageJs(dist: string, route: Route): PageJs {
  const { urls, inline } = scriptsOf(readFileSync(join(dist, route.file), 'utf8'));
  const files = new Set<string>();
  const problems: string[] = [];
  const queue: [from: string, ref: string][] = [
    ...urls.map((u): [string, string] => [route.url, u]),
    ...inline.flatMap((code) => importsOf(code).map((u): [string, string] => [route.url, u])),
  ];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const resolved = resolveScript(dist, next[0], next[1]);
    if ('problem' in resolved) problems.push(resolved.problem);
    else if (!files.has(resolved.file)) {
      files.add(resolved.file);
      const text = readFileSync(join(dist, resolved.file), 'utf8');
      queue.push(...importsOf(text).map((u): [string, string] => [`/${resolved.file}`, u]));
    }
  }
  return { files: [...files].sort(), inline, problems: [...new Set(problems)] };
}

/** The files' sizes gzipped at level 9, summed, measured by size-limit's file plugin. */
export async function gzipBytes(paths: string[]): Promise<number> {
  if (paths.length === 0) return 0;
  const results: unknown = await sizeLimit([filePlugin], {
    checks: [{ files: paths, gzip: true }],
  });
  const size = Array.isArray(results)
    ? (results[0] as { size?: unknown } | undefined)?.size
    : undefined;
  if (typeof size !== 'number') throw new Error('size-limit returned no size.');
  return size;
}

// ---------------------------------------------------------------------------------------------
// The gate.

export interface PageReport {
  url: string;
  type: string;
  bytes: number;
  limits: Record<string, number>;
  files: string[];
  inlineScripts: number;
}

/** Files in dist/ matching the page type's alsoCount patterns. */
function alsoCounted(routes: Route[], patterns: string[]): string[] {
  return routes
    .map((r) => r.file)
    .filter((file) => patterns.some((pattern) => matchesGlob(file, pattern)));
}

async function measurePage(dist: string, route: Route, all: Route[], budget: PageBudget) {
  const js = pageJs(dist, route);
  const files = [...new Set([...js.files, ...alsoCounted(all, budget.alsoCount)])].sort();
  const scratch = mkdtempSync(join(tmpdir(), 'g-js-'));
  try {
    const snippets = js.inline.map((code, i) => {
      const path = join(scratch, `inline-${i}.js`);
      writeFileSync(path, code);
      return path;
    });
    const bytes = await gzipBytes([...files.map((f) => join(dist, f)), ...snippets]);
    return { files, bytes, inline: js.inline.length, problems: js.problems };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const kB = (bytes: number) => bytes / 1000;

function budgetProblems(page: PageReport, thresholds: Thresholds): string[] {
  return Object.keys(page.limits)
    .filter((id) => !meets(limit(thresholds, id), kB(page.bytes)))
    .map(
      (id) =>
        `${page.url} (${page.type}): ${kB(page.bytes).toFixed(2)} kB of gzipped JavaScript, over ${id} (${page.limits[id]} kB).`,
    );
}

async function measureAll(root: string) {
  const dist = join(root, 'dist');
  const thresholds = readThresholds(root);
  const config = parseBudgetConfig(readFileSync(join(root, SIZE_LIMIT_CONFIG), 'utf8'), thresholds);
  const all = findRoutes(dist);
  const pages: PageReport[] = [];
  const problems: string[] = [];
  for (const route of pageRoutes(dist)) {
    const budget = pageTypeOf(config, route.url);
    const measured = await measurePage(dist, route, all, budget);
    const limits = Object.fromEntries(budget.limits.map((id) => [id, limit(thresholds, id).value]));
    const report = {
      url: route.url,
      type: budget.type,
      bytes: measured.bytes,
      limits,
      files: measured.files,
      inlineScripts: measured.inline,
    };
    pages.push(report);
    problems.push(...measured.problems.map((p) => `${route.url} (${budget.type}): ${p}`));
    problems.push(...budgetProblems(report, thresholds));
  }
  const skippedRoutes = skippedTypes(
    config,
    pages.map((p) => p.url),
  );
  return { pages, problems, skippedRoutes };
}

export interface JsBudgetIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-JS. Returns the exit code: 0 pass, 1 fail. */
export async function jsBudgetGate(io: JsBudgetIo): Promise<number> {
  let outcome: Awaited<ReturnType<typeof measureAll>>;
  try {
    outcome = await measureAll(io.root);
  } catch (err) {
    outcome = {
      pages: [],
      problems: [err instanceof Error ? err.message : String(err)],
      skippedRoutes: [],
    };
  }
  const { pages, problems, skippedRoutes } = outcome;
  const largest = pages.reduce((a, p) => Math.max(a, p.bytes), 0);
  const sizes = pages.map((p) => `${p.url} ${kB(p.bytes).toFixed(2)} kB`).join(', ');
  const value =
    pages.length === 0
      ? 'could not measure'
      : `${sizes}${skippedRoutes.length > 0 ? `; skipped: ${skippedRoutes.map((s) => s.split(' ')[0]).join(', ')}` : ''}`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\njs: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (skippedRoutes.length > 0)
    io.write(`  Not built yet, so not measured: ${skippedRoutes.join('; ')}.\n`);
  const metrics = { pages: pages.length, largestBytes: largest };
  if (io.resultFile) {
    writeFileSync(
      io.resultFile,
      JSON.stringify({ value, metrics, pages, skippedRoutes, problems }, null, 2),
    );
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await jsBudgetGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
