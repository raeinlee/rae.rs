// G-HEADERS: security headers on every response. Owner-controlled (whitepaper §2.4, §6.1,
// R-NFR-06, OD-4; ADR-0019, ADR-0136).
//
//   node gates/scripts/headers.ts      writes $GATE_RESULT
//
// A test on the deploy config, run on the built site:
// - wrangler.jsonc and wrangler.production.jsonc (§4.6.5) each serve ./dist as static assets, with
//   the 404 page and no Worker script, because Cloudflare applies _headers only to static assets;
// - dist/_headers, read the way Cloudflare reads it, gives every path the site serves (every file
//   in dist/, and an address it doesn't serve, which gets the 404 page) every R-NFR-06 header;
// - the content security policy allows no inline script and no script from another origin.
//
// The acceptance scenarios (features/site/security-headers.feature) check the same rules on the
// responses wrangler dev serves, with headerProblems below.

import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { findRoutes } from './routes.ts';

/** The R-NFR-06 headers, as HTTP/2 and Playwright name them: lower case. */
export const REQUIRED_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
] as const;

/** An address no page has. Cloudflare answers it with the 404 page, which needs the headers too. */
export const NOT_FOUND_PROBE = '/no-page-has-this-address/';

/** The two Workers' configurations: engineering's and production's (§4.6.5). */
export const DEPLOY_CONFIGS = ['wrangler.jsonc', 'wrangler.production.jsonc'] as const;

/** HSTS must last at least a year. */
const HSTS_MIN_AGE = 31_536_000;

/** Referrer policies that never send a full address to another site. */
const REFERRER_POLICIES = [
  'no-referrer',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
];

// ---------------------------------------------------------------------------------------------
// The _headers file.

export interface Rule {
  pattern: string;
  /** The rule's line in the file, from 1. */
  line: number;
  /** Headers it sets, names in lower case, in order. */
  set: [name: string, value: string][];
  /** Headers it removes ("! Name"), in lower case. */
  detach: string[];
}

/** Reads one line into rules. Returns what is wrong with it, or null. */
function readLine(raw: string, line: number, rules: Rule[]): string | null {
  const text = raw.trim();
  if (text === '' || text.startsWith('#')) return null;
  if (!/^\s/.test(raw)) {
    if (!text.startsWith('/')) return `G-HEADERS reads path rules only, not "${text}".`;
    rules.push({ pattern: text, line, set: [], detach: [] });
    return null;
  }
  const rule = rules.at(-1);
  if (rule === undefined) return 'a header comes before any path.';
  if (text.startsWith('!')) {
    rule.detach.push(text.slice(1).trim().toLowerCase());
    return null;
  }
  const colon = text.indexOf(':');
  if (colon <= 0) return 'not a "Name: value" header line.';
  rule.set.push([text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim()]);
  return null;
}

/** The rules in a _headers file, and the lines the gate can't read. */
export function parseHeadersFile(text: string): { rules: Rule[]; problems: string[] } {
  const rules: Rule[] = [];
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const problem = readLine(raw, i + 1, rules);
    if (problem !== null) problems.push(`line ${i + 1}: ${problem}`);
  });
  return { rules, problems };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A rule's pattern as Cloudflare matches it: "*" matches anything, ":name" one path segment. */
function matcher(pattern: string): RegExp {
  const parts = pattern.split(/(\*|:[A-Za-z_]\w*)/);
  const source = parts.map((part, i) => {
    if (i % 2 === 0) return escapeRegExp(part);
    return part === '*' ? '.*' : '[^/]+';
  });
  return new RegExp(`^${source.join('')}$`);
}

/**
 * The headers Cloudflare sends for a path: every matching rule applies, a header set by two rules
 * gets both values joined with a comma, and a detached header is removed.
 */
export function headersFor(rules: Rule[], path: string): Map<string, string> {
  const pathname = path.replace(/\?.*$/s, '');
  const headers = new Map<string, string>();
  const detached = new Set<string>();
  for (const rule of rules.filter((r) => matcher(r.pattern).test(pathname))) {
    for (const [name, value] of rule.set) {
      const before = headers.get(name);
      headers.set(name, before === undefined ? value : `${before}, ${value}`);
    }
    for (const name of rule.detach) detached.add(name);
  }
  for (const name of detached) headers.delete(name);
  return headers;
}

// ---------------------------------------------------------------------------------------------
// What each header must say.

/** Script sources that only ever allow the site's own scripts. */
const OWN_SCRIPTS = /^(?:'self'|'none'|'sha(?:256|384|512)-[A-Za-z0-9+/_=-]+')$/i;

function directivesOf(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

function sourceProblems(directive: string, sources: string[]): string[] {
  return sources.flatMap((source) => {
    if (source.toLowerCase() === "'unsafe-inline'") {
      return [`${directive} allows inline scripts ('unsafe-inline').`];
    }
    if (OWN_SCRIPTS.test(source)) return [];
    return source.startsWith("'")
      ? [`${directive} allows ${source}.`]
      : [`${directive} allows scripts from ${source}.`];
  });
}

function onePolicyProblems(policy: string): string[] {
  const directives = directivesOf(policy);
  const governing = ['script-src', 'script-src-elem', 'script-src-attr'];
  // default-src governs scripts only when script-src is absent.
  if (!directives.has('script-src')) governing.push('default-src');
  if (!directives.has('script-src') && !directives.has('default-src')) {
    return ['the policy has neither script-src nor default-src, so it allows every script.'];
  }
  return governing.flatMap((name) => sourceProblems(name, directives.get(name) ?? []));
}

/** What in a content security policy lets a script run that the site didn't ship itself. */
export function scriptPolicyProblems(csp: string): string[] {
  return csp.split(',').flatMap(onePolicyProblems);
}

function hstsProblems(value: string): string[] {
  const age = /(?:^|;)\s*max-age\s*=\s*"?(\d+)"?/i.exec(value)?.[1];
  return age !== undefined && Number(age) >= HSTS_MIN_AGE
    ? []
    : [`strict-transport-security: max-age must be at least ${HSTS_MIN_AGE} (one year).`];
}

function referrerProblems(value: string): string[] {
  // A list names fallbacks; browsers use the last policy they know.
  const policy = value
    .slice(value.lastIndexOf(',') + 1)
    .trim()
    .toLowerCase();
  return REFERRER_POLICIES.includes(policy)
    ? []
    : [`referrer-policy "${value}" is not one of: ${REFERRER_POLICIES.join(', ')}.`];
}

const CHECKS: Record<(typeof REQUIRED_HEADERS)[number], (value: string) => string[]> = {
  'content-security-policy': (v) =>
    scriptPolicyProblems(v).map((p) => `content-security-policy: ${p}`),
  'strict-transport-security': hstsProblems,
  'x-content-type-options': (v) =>
    v.trim().toLowerCase() === 'nosniff' ? [] : ['x-content-type-options must be "nosniff".'],
  'referrer-policy': referrerProblems,
  'permissions-policy': (v) => (v.trim() === '' ? ['permissions-policy is empty.'] : []),
};

/** What is missing or wrong in one response's headers, keyed by lower-case name. */
export function headerProblems(headers: ReadonlyMap<string, string>): string[] {
  return REQUIRED_HEADERS.flatMap((name) => {
    const value = headers.get(name);
    return value === undefined ? [`${name} is missing.`] : CHECKS[name](value);
  });
}

// ---------------------------------------------------------------------------------------------
// The deploy config.

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const NO_WORKER = 'Cloudflare does not apply _headers to responses a Worker script makes.';

function workerProblems(file: string, config: Data): string[] {
  const problems = 'main' in config ? [`${file} sets "main": ${NO_WORKER}`] : [];
  const envs = isObject(config.env) ? Object.entries(config.env) : [];
  for (const [name, env] of envs) {
    if (isObject(env) && 'main' in env) {
      problems.push(`${file} sets "main" in env.${name}: ${NO_WORKER}`);
    }
  }
  return problems;
}

function assetProblems(file: string, config: Data): string[] {
  const assets = isObject(config.assets) ? config.assets : {};
  const dir = assets.directory;
  const problems: string[] = [];
  if (typeof dir !== 'string' || dir.replace(/^\.\//, '').replace(/\/+$/, '') !== 'dist') {
    const shown = typeof dir === 'string' ? JSON.stringify(dir) : 'nothing';
    problems.push(`${file} must serve assets from ./dist, not ${shown}.`);
  }
  if (assets.not_found_handling !== '404-page') {
    problems.push(`${file} must set assets.not_found_handling to "404-page" (R-CNT-02).`);
  }
  if (assets.run_worker_first !== undefined && assets.run_worker_first !== false) {
    problems.push(`${file} sets assets.run_worker_first: every response must be a static asset.`);
  }
  return problems;
}

/** What in a deploy config would stop Cloudflare serving dist/ as static assets with _headers. */
export function deployConfigProblems(text: string, file = 'wrangler.jsonc'): string[] {
  const parsed = ts.parseConfigFileTextToJson(file, text);
  const config: unknown = parsed.config;
  if (parsed.error !== undefined || !isObject(config)) {
    return [`${file} is not a JSON object (JSON with comments allowed).`];
  }
  return [...workerProblems(file, config), ...assetProblems(file, config)];
}

// ---------------------------------------------------------------------------------------------
// The gate.

function routesOf(dist: string): string[] | string {
  try {
    return [...findRoutes(dist).map((route) => route.url), NOT_FOUND_PROBE];
  } catch (err) {
    // findRoutes throws only Errors.
    return (err as Error).message;
  }
}

function check(root: string): { paths: string[]; problems: string[] } {
  const problems = DEPLOY_CONFIGS.flatMap((name) => {
    const config = join(root, name);
    if (!existsSync(config)) return [`${name} is missing.`];
    return deployConfigProblems(readFileSync(config, 'utf8'), name);
  });
  const paths = routesOf(join(root, 'dist'));
  if (typeof paths === 'string') return { paths: [], problems: [paths, ...problems] };
  const file = join(root, 'dist', '_headers');
  if (!existsSync(file)) {
    problems.push(
      'dist/_headers is missing: put the headers in public/_headers, which the build copies.',
    );
    return { paths, problems };
  }
  const { rules, problems: lines } = parseHeadersFile(readFileSync(file, 'utf8'));
  problems.push(...lines.map((p) => `dist/_headers ${p}`));
  for (const path of paths) {
    problems.push(...headerProblems(headersFor(rules, path)).map((p) => `${path}: ${p}`));
  }
  return { paths, problems };
}

export interface HeadersIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-HEADERS. Returns the exit code: 0 pass, 1 fail. */
export function headersGate(io: HeadersIo): number {
  const { paths, problems } = check(io.root);
  const value = `${paths.length} path(s), ${REQUIRED_HEADERS.length} required headers each, ${problems.length} problems`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nheaders: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) {
    const metrics = { paths: paths.length, problems: problems.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, paths, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = headersGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
