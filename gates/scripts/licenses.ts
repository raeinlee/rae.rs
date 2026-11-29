// G-DEPS's license step. Owner-controlled (whitepaper §2.4, §6.1 v0.7.1; ADR-0012).
//
// Licenses matter only for code that reaches visitors (§6.1). That code is what client-side
// scripts in src/ import, and every package those bring with them. This module finds it:
// - clientImports(): the packages imported by <script> elements in .astro files, following local
//   modules under src/. Frontmatter runs at build time, so its imports don't count.
// - shippedPackages(): those packages and everything they depend on, from pnpm-lock.yaml.
// - spdxAllows(): whether a license expression is allowed, given gates/licenses.json.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { parseAllDocuments } from 'yaml';

export const LICENSE_POLICY = 'gates/licenses.json';

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isTextList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x !== '');

// ---------------------------------------------------------------------------------------------
// SPDX license expressions: LICENSE, WITH, AND, OR and parentheses. AND binds tighter than OR.

class SpdxError extends Error {}

/** A recursive-descent reader over the expression's tokens. */
class SpdxReader {
  private at = 0;
  private readonly tokens: string[];
  private readonly ok: Set<string>;

  constructor(tokens: string[], ok: Set<string>) {
    this.tokens = tokens;
    this.ok = ok;
  }

  private next(): string | undefined {
    return this.tokens[this.at]?.toUpperCase();
  }

  private take(): string {
    const token = this.tokens[this.at++];
    if (token === undefined) throw new SpdxError();
    return token;
  }

  private atom(): boolean {
    const token = this.take();
    if (/^(AND|OR|WITH|\))$/i.test(token)) throw new SpdxError();
    if (token === '(') {
      const inner = this.or();
      if (this.take() !== ')') throw new SpdxError();
      return inner;
    }
    // An exception only adds permissions, so the license it modifies decides.
    if (this.next() === 'WITH') {
      this.at++;
      this.take();
    }
    return this.ok.has(token.toLowerCase());
  }

  private and(): boolean {
    let result = this.atom();
    while (this.next() === 'AND') {
      this.at++;
      result = this.atom() && result;
    }
    return result;
  }

  or(): boolean {
    let result = this.and();
    while (this.next() === 'OR') {
      this.at++;
      result = this.and() || result;
    }
    return result;
  }

  /** The whole expression's value; it throws if anything is left over. */
  read(): boolean {
    const result = this.or();
    if (this.at !== this.tokens.length) throw new SpdxError();
    return result;
  }
}

/** Whether the expression can be satisfied with allowed licenses. False if it can't be read. */
export function spdxAllows(expression: string, allowed: Set<string>): boolean {
  const tokens = expression.replace(/[()]/g, ' $& ').trim().split(/\s+/).filter(Boolean);
  const ok = new Set([...allowed].map((l) => l.toLowerCase()));
  try {
    return tokens.length > 0 && new SpdxReader(tokens, ok).read();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// gates/licenses.json

export interface LicenseGroup {
  licenses: string[];
  packages: string[];
}

export interface LicensePolicy {
  shipped: Set<string>;
  fonts: LicenseGroup;
  data: LicenseGroup;
}

function groupProblems(name: string, group: unknown): string[] {
  if (!isObject(group) || !isTextList(group.licenses) || !isTextList(group.packages)) {
    return [`"${name}" must be an object with "licenses" and "packages", lists of text.`];
  }
  return Object.keys(group)
    .filter((k) => k !== 'licenses' && k !== 'packages')
    .map((k) => `"${name}" has an unknown key "${k}".`);
}

/** Parses gates/licenses.json, or throws naming every problem. */
export function parseLicensePolicy(text: string): LicensePolicy {
  const fail = (problems: string[]) =>
    new Error(`${LICENSE_POLICY}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw fail([`the file is not valid JSON (${String(err)}).`]);
  }
  if (!isObject(data)) throw fail(['the file must hold a JSON object.']);
  const problems = Object.keys(data)
    .filter((k) => !['$comment', 'shipped', 'fonts', 'data'].includes(k))
    .map((k) => `the file has an unknown key "${k}".`);
  if (!isTextList(data.shipped) || data.shipped.length === 0) {
    problems.push('"shipped" must be a non-empty list of SPDX license ids.');
  }
  problems.push(...groupProblems('fonts', data.fonts), ...groupProblems('data', data.data));
  if (problems.length > 0) throw fail(problems);
  const { fonts, data: dataGroup } = data as { fonts: LicenseGroup; data: LicenseGroup };
  return { shipped: new Set(data.shipped as string[]), fonts, data: dataGroup };
}

/** The licenses a shipped package may have: the shipped list, plus fonts or data if named there. */
export function allowedFor(name: string, policy: LicensePolicy): Set<string> {
  const allowed = new Set(policy.shipped);
  for (const group of [policy.fonts, policy.data]) {
    if (group.packages.includes(name)) for (const l of group.licenses) allowed.add(l);
  }
  return allowed;
}

// ---------------------------------------------------------------------------------------------
// What client-side code imports.

/** Astro's directives for framework islands, which G-DEPS can't follow. */
const CLIENT_DIRECTIVE = /\bclient:(?:load|idle|visible|media|only)\b/;
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const DATA_SCRIPT = /\btype\s*=\s*["']?(?:application\/(?:ld\+)?json|importmap|speculationrules)/i;
const MODULE_EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '/index.ts', '/index.js'];

function filesUnder(dir: string): string[] {
  try {
    return readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .map((f) => join(dir, f))
      .filter((f) => statSync(f).isFile())
      .sort();
  } catch {
    return [];
  }
}

/** An .astro file's template: everything after its frontmatter. */
function template(text: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---[^\n]*\n?/.exec(text);
  return m ? text.slice(m[0].length) : text;
}

/** The package a bare import names, or null for imports that load no package. */
function packageOf(spec: string): string | null {
  if (spec.startsWith('astro:')) return 'astro';
  if (/^[a-z][a-z0-9+.-]*:/i.test(spec) || spec.startsWith('/')) return null;
  return spec
    .split('/')
    .slice(0, spec.startsWith('@') ? 2 : 1)
    .join('/');
}

const importsOf = (code: string) =>
  ts.preProcessFile(code, true, true).importedFiles.map((f) => f.fileName);

/** A local module under src/, trying the extensions a bundler would. */
function resolveLocal(src: string, from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const ext of MODULE_EXTENSIONS) {
    const file = `${base}${ext}`;
    if (
      !relative(src, file).startsWith('..') &&
      statSync(file, { throwIfNoEntry: false })?.isFile()
    ) {
      return file;
    }
  }
  return null;
}

const DIRECTIVE_PROBLEM =
  'a client: directive. G-DEPS can only follow <script> elements, so a framework island needs a gate-change (§4.5).';

/** One file's starting points: its bundled <script> elements, and any framework island. */
function entryPointsIn(root: string, file: string, queue: [string, string][], problems: string[]) {
  const ext = extname(file);
  const text = readFileSync(file, 'utf8');
  const body = ext === '.astro' ? template(text) : text;
  if (CLIENT_DIRECTIVE.test(body)) problems.push(`${relative(root, file)}: ${DIRECTIVE_PROBLEM}`);
  if (ext !== '.astro') return;
  for (const [, attrs = '', code = ''] of body.matchAll(SCRIPT)) {
    for (const spec of scriptImports(attrs, code)) queue.push([file, spec]);
  }
}

/** What one <script> element loads: nothing if Astro leaves it inline or it holds data. */
function scriptImports(attrs: string, code: string): string[] {
  if (/\bis:inline\b/.test(attrs) || DATA_SCRIPT.test(attrs)) return [];
  const src = /\bsrc\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1];
  return src ? [src] : importsOf(code);
}

/** One import: a package to record, or a local module whose own imports join the queue. */
function follow(ctx: { root: string; src: string; seen: Set<string> }, item: [string, string]) {
  const [from, spec] = item;
  if (!spec.startsWith('.')) {
    const name = spec.startsWith('node:') ? null : packageOf(spec);
    return { packages: name ? [name] : [], next: [], problem: null };
  }
  const file = resolveLocal(ctx.src, from, spec);
  if (!file) {
    const problem = `${relative(ctx.root, from)}: imports ${spec}, which is not a file under src/.`;
    return { packages: [], next: [], problem };
  }
  if (ctx.seen.has(file)) return { packages: [], next: [], problem: null };
  ctx.seen.add(file);
  const next = importsOf(readFileSync(file, 'utf8')).map((s): [string, string] => [file, s]);
  return { packages: [], next, problem: null };
}

/** Packages that client-side code in src/ imports, following local modules. */
export function clientImports(root: string): { packages: string[]; problems: string[] } {
  const src = join(root, 'src');
  const queue: [string, string][] = [];
  const problems: string[] = [];
  for (const file of filesUnder(src).filter((f) => /\.(astro|mdx)$/.test(f))) {
    entryPointsIn(root, file, queue, problems);
  }
  const packages = new Set<string>();
  const ctx = { root, src, seen: new Set<string>() };
  for (let item = queue.shift(); item; item = queue.shift()) {
    const step = follow(ctx, item);
    for (const name of step.packages) packages.add(name);
    queue.push(...step.next);
    if (step.problem) problems.push(step.problem);
  }
  return { packages: [...packages].sort(), problems: problems.sort() };
}

// ---------------------------------------------------------------------------------------------
// What those packages bring with them, from pnpm-lock.yaml.

export interface Lockfile {
  /** Each direct dependency's resolved version, peer suffix included, by name. */
  importer: Map<string, string>;
  /** Each installed package (name@version, peer suffix included) and what it depends on. */
  snapshots: Map<string, string[]>;
}

const DIRECT = ['dependencies', 'devDependencies', 'optionalDependencies'];

/** Reads the project's document from pnpm-lock.yaml. pnpm 12 writes its own one first. */
export function readLockfile(root: string): Lockfile {
  const docs = parseAllDocuments(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8')).map((d) =>
    d.toJS(),
  );
  const project = docs.find(
    (d) => isObject(d?.importers?.['.']) && DIRECT.some((f) => f in d.importers['.']),
  );
  if (!project) throw new Error('pnpm-lock.yaml holds no dependencies for the project.');
  const importer = new Map<string, string>();
  for (const field of DIRECT) {
    for (const [name, entry] of Object.entries(project.importers['.'][field] ?? {})) {
      importer.set(name, String((entry as { version: unknown }).version));
    }
  }
  const snapshots = new Map<string, string[]>();
  for (const [key, snap] of Object.entries<Data | null>(project.snapshots ?? {})) {
    const deps = ['dependencies', 'optionalDependencies'].flatMap((f) =>
      Object.entries((snap?.[f] as Record<string, string> | undefined) ?? {}).map(
        ([n, v]) => `${n}@${v}`,
      ),
    );
    snapshots.set(key, deps);
  }
  return { importer, snapshots };
}

/** name@version, without pnpm's peer-dependency suffix. */
const idOf = (key: string) => key.replace(/\(.*$/, '');

/** The packages client code imports, and every package they depend on, as name@version. */
export function shippedPackages(
  lock: Lockfile,
  roots: string[],
): { packages: string[]; problems: string[] } {
  const problems: string[] = [];
  const queue: string[] = [];
  for (const name of roots) {
    const version = lock.importer.get(name);
    if (version === undefined) {
      problems.push(`client code imports ${name}, which package.json does not list.`);
    } else queue.push(`${name}@${version}`);
  }
  const seen = new Set<string>();
  for (let key = queue.shift(); key; key = queue.shift()) {
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(...(lock.snapshots.get(key) ?? []));
  }
  return { packages: [...new Set([...seen].map(idOf))].sort(), problems };
}
