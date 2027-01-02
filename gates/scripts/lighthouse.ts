// G-LH: Lighthouse on the built site. Owner-controlled (whitepaper §2.4, §6.1, R-NFR-01, R-NFR-05;
// ADR-0010, ADR-0131, ADR-0136).
//
//   node gates/scripts/lighthouse.ts      writes $GATE_RESULT
//
// Measures /, the first post, /work/, /about/, /chain/, /verify/ and the not-found page, as far as
// they exist in dist/; the report names the ones it skipped. Lighthouse CI collects 3 runs per page with the
// settings in gates/lighthouserc.json, using Playwright's Chromium. The gate then reads the saved
// Lighthouse reports itself: each page must have run exactly 3 times on the mobile profile with
// simulated throttling, and the median of each measurement must meet its limit in
// gates/thresholds.json: performance, LCP, TBT and CLS (R-NFR-01) and SEO (R-NFR-05).
//
// Under the publish profile it measures the home page and one changed post (D-29, ADR-0152).

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSERS_DIR } from './playwright-gate.ts';
import { type Publication, publicationIn, unchangedPages } from './publication.ts';
import { findRoutes, type Route } from './routes.ts';
import { type Limit, limit, meets, readThresholds, type Thresholds } from './thresholds.ts';

export const LIGHTHOUSE_CONFIG = 'gates/lighthouserc.json';
/** Where Lighthouse CI saves its reports, under the directory it runs in. */
export const LHCI_DIR = '.lighthouseci';
export const REPORTS_DIR = 'reports/lighthouse';
/** R-NFR-01: the median of 3 runs. gates/lighthouserc.json asks Lighthouse CI for the same. */
export const RUNS = 3;

export interface Target {
  name: string;
  url: string;
}

const firstPost = (routes: Route[]): Route | undefined =>
  routes
    .filter((r) => r.kind === 'page' && /^\/posts\/[^/]+\/$/.test(r.url))
    .sort((a, b) => (a.url < b.url ? -1 : 1))[0];

/** The pages §6.1 names, each with how to find it in dist/ and how to name it when absent. */
const TARGETS: { name: string; absent: string; find: (routes: Route[]) => Route | undefined }[] = [
  { name: 'home', absent: '/', find: (rs) => rs.find((r) => r.url === '/') },
  {
    name: 'post',
    absent: '/posts/<slug>/',
    find: firstPost,
  },
  { name: 'work', absent: '/work/', find: (rs) => rs.find((r) => r.url === '/work/') },
  { name: 'about', absent: '/about/', find: (rs) => rs.find((r) => r.url === '/about/') },
  { name: 'chain', absent: '/chain/', find: (rs) => rs.find((r) => r.url === '/chain/') },
  { name: 'verify', absent: '/verify/', find: (rs) => rs.find((r) => r.url === '/verify/') },
  { name: '404', absent: '/404.html', find: (rs) => rs.find((r) => r.kind === 'not-found') },
];

/** For a publication: the home page, and the first changed post, or else the first post. */
function publicationTargets(routes: Route[], publication: Publication): Target[] {
  const { files } = unchangedPages(publication);
  const post = firstPost(routes.filter((r) => !files.has(r.file))) ?? firstPost(routes);
  return [{ name: 'home', url: '/' }, ...(post ? [{ name: 'post', url: post.url }] : [])];
}

/** The pages to measure, from the routes in dist/ (sorted by address), and those not built yet. */
export function lighthouseTargets(
  routes: Route[],
  publication?: Publication,
): { targets: Target[]; skipped: string[] } {
  if (publication) return { targets: publicationTargets(routes, publication), skipped: [] };
  const targets: Target[] = [];
  const skipped: string[] = [];
  for (const { name, absent, find } of TARGETS) {
    const route = find(routes);
    if (route) targets.push({ name, url: route.url });
    else skipped.push(`${name} (${absent})`);
  }
  return { targets, skipped };
}

/** The middle value, or the mean of the middle two. NaN for no values. */
export function median(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? Number.NaN;
  return sorted.length % 2 === 1 ? upper : ((sorted[mid - 1] ?? Number.NaN) + upper) / 2;
}

/** The parts of a Lighthouse result the gate reads. */
export interface Lhr {
  requestedUrl?: string;
  lighthouseVersion?: string;
  runtimeError?: { code?: string; message?: string };
  configSettings?: {
    formFactor?: string;
    screenEmulation?: { mobile?: boolean };
    throttlingMethod?: string;
  };
  categories?: Record<string, { score?: number | null } | undefined>;
  audits?: Record<string, { numericValue?: number } | undefined>;
}

type Metric = 'performance' | 'lcp' | 'tbt' | 'cls' | 'seo';

/** Each measurement: its limit, its label, its unit in messages, and how to read it. */
const METRICS: {
  key: Metric;
  limit: string;
  label: string;
  unit: string;
  read: (l: Lhr) => number;
}[] = [
  {
    key: 'performance',
    limit: 'lighthouse.performance',
    label: 'performance',
    unit: '',
    read: (l) => score(l, 'performance'),
  },
  {
    key: 'lcp',
    limit: 'lighthouse.lcp',
    label: 'LCP',
    unit: ' ms',
    read: (l) => audit(l, 'largest-contentful-paint'),
  },
  {
    key: 'tbt',
    limit: 'lighthouse.tbt',
    label: 'TBT',
    unit: ' ms',
    read: (l) => audit(l, 'total-blocking-time'),
  },
  {
    key: 'cls',
    limit: 'lighthouse.cls',
    label: 'CLS',
    unit: '',
    read: (l) => audit(l, 'cumulative-layout-shift'),
  },
  { key: 'seo', limit: 'lighthouse.seo', label: 'SEO', unit: '', read: (l) => score(l, 'seo') },
];

/** A category's score from 0 to 100, as §3 writes it. Lighthouse writes 0 to 1 (ADR-0004). */
function score(l: Lhr, category: string): number {
  const value = l.categories?.[category]?.score;
  return typeof value === 'number' ? Math.round(value * 100) : Number.NaN;
}

function audit(l: Lhr, id: string): number {
  const value = l.audits?.[id]?.numericValue;
  return typeof value === 'number' ? value : Number.NaN;
}

export type PageResult = Target & { runs: number } & Record<Metric, number>;

const pathOf = (l: Lhr) => {
  try {
    return new URL(l.requestedUrl ?? '').pathname;
  } catch {
    return '(no address)';
  }
};

/** Problems with how a page's runs were made, before any number is compared. */
function runProblems(at: string, runs: Lhr[]): string[] {
  const problems: string[] = [];
  if (runs.length !== RUNS)
    problems.push(`${at}: Lighthouse ran ${runs.length} time(s), expected ${RUNS}.`);
  for (const run of runs) {
    const settings = run.configSettings ?? {};
    if (run.runtimeError) {
      const { code, message } = run.runtimeError;
      problems.push(`${at}: Lighthouse could not finish a run (${code}: ${message}).`);
    }
    if (settings.formFactor !== 'mobile' || settings.screenEmulation?.mobile !== true) {
      problems.push(`${at}: a run was not on the mobile profile.`);
    }
    if (settings.throttlingMethod !== 'simulate') {
      problems.push(`${at}: a run used "${settings.throttlingMethod}" throttling, not "simulate".`);
    }
  }
  return problems;
}

const shown = (value: number) => String(Math.round(value * 100) / 100);

function limitProblem(
  at: string,
  metric: (typeof METRICS)[number],
  value: number,
  lim: Limit,
): string | null {
  if (Number.isNaN(value)) return `${at}: ${metric.label} could not be measured.`;
  if (meets(lim, value)) return null;
  const side = lim.direction === 'min' ? 'under' : 'over';
  const measured = metric.unit === ' ms' ? String(Math.round(value)) : shown(value);
  return `${at}: ${metric.label} ${measured}${metric.unit}, ${side} ${metric.limit} (${lim.value}${metric.unit}).`;
}

interface Judged {
  problems: string[];
  warnings: string[];
}

/** One page's runs: how they were made, and each median against its limit. */
function judgePage(target: Target, lhrs: Lhr[], thresholds: Thresholds, out: Judged): PageResult {
  const at = `${target.name} (${target.url})`;
  const runs = lhrs.filter((l) => pathOf(l) === target.url);
  out.problems.push(...runProblems(at, runs));
  const result = { ...target, runs: runs.length } as PageResult;
  for (const metric of METRICS) {
    // A measurement missing from any run can't be judged: it counts as not measured.
    const values = runs.map(metric.read);
    result[metric.key] = values.some(Number.isNaN) ? Number.NaN : median(values);
    const lim = limit(thresholds, metric.limit);
    const problem = runs.length === 0 ? null : limitProblem(at, metric, result[metric.key], lim);
    if (problem) (lim.blocking === false ? out.warnings : out.problems).push(problem);
  }
  return result;
}

/** Compares each page's medians with its limits. Warnings come from limits that don't block. */
export function judgeLighthouse(lhrs: Lhr[], targets: Target[], thresholds: Thresholds) {
  const out: Judged = { problems: [], warnings: [] };
  const pages = targets.map((target) => judgePage(target, lhrs, thresholds, out));
  const asked = new Set(targets.map((t) => t.url));
  for (const path of new Set(lhrs.map(pathOf).filter((p) => !asked.has(p)))) {
    out.problems.push(`Lighthouse measured ${path}, which G-LH did not ask for.`);
  }
  return { pages, ...out };
}

/** The environment without the variables Lighthouse CI reads as options (LHCI_*) or test hooks. */
export function lhciEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/^lhci/i.test(key)));
}

/** Runs Lighthouse CI in `cwd` with exactly these arguments and this environment. */
export type Collector = (cwd: string, args: string[], env: NodeJS.ProcessEnv) => number;

const LHCI_CLI = 'node_modules/@lhci/cli/src/cli.js';

export const runCollect: Collector = (cwd, args, env) => {
  const out = spawnSync(process.execPath, [join(cwd, LHCI_CLI), ...args], {
    cwd,
    env,
    stdio: 'inherit',
  });
  return out.status ?? 1;
};

/** Playwright's Chromium, installed by `playwright-gate.ts install` into .cache/tools. */
export function playwrightChromium(root: string): string {
  const script =
    "import('@playwright/test').then((m) => process.stdout.write(m.chromium.executablePath()))";
  const out = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(root, BROWSERS_DIR) },
    encoding: 'utf8',
  });
  const path = out.stdout.trim();
  if (out.status !== 0 || !existsSync(path)) {
    throw new Error(
      `Chromium is not installed at "${path}": run playwright-gate.ts install first.`,
    );
  }
  return path;
}

function readLhrs(root: string): Lhr[] {
  const dir = join(root, LHCI_DIR);
  if (!existsSync(dir)) return [];
  rmSync(join(root, REPORTS_DIR), { recursive: true, force: true });
  cpSync(dir, join(root, REPORTS_DIR), { recursive: true });
  return readdirSync(dir)
    .filter((f) => /^lhr-.*\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Lhr);
}

export interface LighthouseIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
  collect: Collector;
  chromePath: (root: string) => string;
  /** The candidate to check, under the publish profile. */
  publication?: Publication | undefined;
}

function summary(pages: PageResult[], skipped: string[]): string {
  const parts = pages.map(
    (p) =>
      `${p.name}: performance ${shown(p.performance)}, LCP ${Math.round(p.lcp)} ms, TBT ${Math.round(p.tbt)} ms, CLS ${shown(p.cls)}, SEO ${shown(p.seo)}`,
  );
  if (skipped.length > 0) parts.push(`skipped: ${skipped.map((s) => s.split(' ')[0]).join(', ')}`);
  return parts.join('; ');
}

function measure(io: LighthouseIo) {
  const thresholds = readThresholds(io.root);
  const { targets, skipped } = lighthouseTargets(findRoutes(join(io.root, 'dist')), io.publication);
  rmSync(join(io.root, LHCI_DIR), { recursive: true, force: true });
  const args = [
    'collect',
    `--config=${LIGHTHOUSE_CONFIG}`,
    '--staticDistDir=dist',
    `--chromePath=${io.chromePath(io.root)}`,
    ...targets.map((t) => `--url=${t.url}`),
  ];
  const status = io.collect(io.root, args, lhciEnv(io.env));
  const judged = judgeLighthouse(readLhrs(io.root), targets, thresholds);
  if (status !== 0) judged.problems.unshift(`Lighthouse CI exited with code ${status}.`);
  return { ...judged, skipped };
}

function report(io: LighthouseIo, outcome: ReturnType<typeof measure>): void {
  const { pages, problems, warnings, skipped } = outcome;
  const value = pages.length === 0 ? 'could not measure' : summary(pages, skipped);
  const lines = [`\nlighthouse: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  lines.push(...problems.map((p) => `  - ${p}`), ...warnings.map((w) => `  ! ${w}`));
  if (skipped.length > 0) lines.push(`  Not built yet, so not measured: ${skipped.join('; ')}.`);
  io.write(`${lines.join('\n')}\n`);
  const metrics: Record<string, number> = { pages: pages.length };
  for (const p of pages) {
    for (const m of METRICS) metrics[`${p.name}.${m.key}`] = p[m.key];
  }
  if (!io.resultFile) return;
  const result = { value, metrics, pages, skippedRoutes: skipped, problems, warnings };
  writeFileSync(io.resultFile, JSON.stringify(result, null, 2));
}

/** Runs G-LH. Returns the exit code: 0 pass, 1 fail. */
export async function lighthouseGate(io: LighthouseIo): Promise<number> {
  let outcome: ReturnType<typeof measure>;
  try {
    outcome = measure(io);
  } catch (err) {
    const problem = err instanceof Error ? err.message : String(err);
    outcome = { pages: [], problems: [problem], warnings: [], skipped: [] };
  }
  report(io, outcome);
  return outcome.problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await lighthouseGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    collect: runCollect,
    chromePath: playwrightChromium,
    publication: publicationIn(process.env),
  });
}
