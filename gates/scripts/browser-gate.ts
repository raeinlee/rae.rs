// Browser checks on every page of the built site: G-A11Y and G-VIS. Owner-controlled
// (whitepaper §2.4, §6.1; ADR-0009).
//
//   node gates/scripts/browser-gate.ts a11y     G-A11Y; writes $GATE_RESULT
//   node gates/scripts/browser-gate.ts visual   G-VIS; writes $GATE_RESULT
//
// Both check every page in dist/, in the light and dark themes, at 375 and 1280 px, in Chromium,
// Firefox and WebKit. The specs build their tests from browserCases(), so the gate knows exactly
// which tests must have run and passed.
// - G-A11Y: tests/e2e/a11y.spec.ts runs axe and attaches its results. The gate reads them: no
//   violation, and no rule left out.
// - G-VIS: tests/e2e/visual.spec.ts compares full-page screenshots with the committed baselines,
//   allowing visual.pixelDiff (gates/thresholds.json). Baselines are made on Linux in CI, so on
//   any other system the gate is skipped. A missing baseline fails the gate; Playwright writes it,
//   and the gate copies it into reports/ to be downloaded and committed.

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BROWSERS_DIR,
  type CliRunner,
  ENGINES,
  engineProblems,
  type PlaywrightReport,
  reportProblems,
  runCli,
  testRuns,
} from './playwright-gate.ts';
import { pageRoutes } from './routes.ts';
import { limit, readThresholds } from './thresholds.ts';

export const A11Y_SPEC = 'tests/e2e/a11y.spec.ts';
export const VISUAL_SPEC = 'tests/e2e/visual.spec.ts';
export const NEW_BASELINES_DIR = 'reports/playwright/new-baselines';
/** No page has this address, so the host answers it with the not-found page. */
export const NOT_FOUND_ADDRESS = '/no-page-at-this-address/';

export const THEMES = ['light', 'dark'] as const;
export const WIDTHS = [375, 1280] as const;
export type Theme = (typeof THEMES)[number];

export interface BrowserCase {
  /** The test's title: the route's address, the theme and the width. */
  title: string;
  /** The address to open: the route's, or an unknown one for the not-found page. */
  address: string;
  theme: Theme;
  width: number;
  /** The baseline's file name, without Playwright's project and platform suffix. */
  screenshot: string;
}

/** A file name for a page's screenshot: its address with anything but letters, digits, "." and "-" as "_". */
export function screenshotName(url: string, theme: Theme, width: number): string {
  const path = url.replace(/^\/|\/$/g, '');
  const base = path === '' ? 'index' : path.replace(/[^a-zA-Z0-9.-]+/g, '_');
  return `${base}-${theme}-${width}.png`;
}

/** Every page in dist/, in each theme, at each width. */
export function browserCases(dist: string): BrowserCase[] {
  return pageRoutes(dist).flatMap((route) =>
    THEMES.flatMap((theme) =>
      WIDTHS.map((width) => ({
        title: `${route.url} ${theme} ${width}px`,
        address: route.kind === 'not-found' ? NOT_FOUND_ADDRESS : route.url,
        theme,
        width,
        screenshot: screenshotName(route.url, theme, width),
      })),
    ),
  );
}

/** visual.pixelDiff, a percentage of pixels, as the fraction Playwright's maxDiffPixelRatio reads. */
export function maxDiffRatio(root: string): number {
  return limit(readThresholds(root), 'visual.pixelDiff').value / 100;
}

export interface Attachment {
  name: string;
  contentType: string;
  body?: string;
}

export interface CaseResult {
  title: string;
  project: string;
  status: string;
  attachments: Attachment[];
}

interface Spec {
  title: string;
  tests: { projectName: string; status: string; results?: { attachments?: Attachment[] }[] }[];
}
interface Suite {
  specs?: Spec[];
  suites?: Suite[];
}

/** Every test in a report, with the attachments of its last attempt. */
export function caseResults(report: PlaywrightReport): CaseResult[] {
  const walk = (suite: Suite): CaseResult[] => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => ({
        title: spec.title,
        project: t.projectName,
        status: t.status,
        attachments: t.results?.at(-1)?.attachments ?? [],
      })),
    ),
    ...(suite.suites ?? []).flatMap(walk),
  ];
  return ((report.suites ?? []) as Suite[]).flatMap(walk);
}

interface AxeResults {
  violations: { id: string; nodes: unknown[] }[];
  toolOptions?: { runOnly?: unknown; rules?: Record<string, { enabled?: boolean }> };
}

function readAxe(attachment: Attachment): AxeResults | null {
  try {
    return JSON.parse(Buffer.from(attachment.body ?? '', 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

/** True when axe ran only some rules, or with some switched off. */
const limited = (results: AxeResults) =>
  results.toolOptions?.runOnly !== undefined ||
  Object.values(results.toolOptions?.rules ?? {}).some((rule) => rule.enabled === false);

function axeProblem(result: CaseResult): string[] {
  const at = `${result.project}: "${result.title}"`;
  const attachment = result.attachments.find((a) => a.name === 'axe-results');
  if (!attachment) return [`${at}: no axe results were attached.`];
  const axe = readAxe(attachment);
  if (!axe) return [`${at}: the axe results are not JSON.`];
  if (limited(axe)) return [`${at}: axe ran with some rules left out (ADR-0009).`];
  if (axe.violations.length === 0) return [];
  const found = axe.violations.map((v) => `${v.id} (${v.nodes.length})`).join(', ');
  return [`${at}: axe found ${found}.`];
}

/** What axe reported across the tests: violations, missing results, or a limited run. */
export function axeProblems(results: CaseResult[]): string[] {
  return results.flatMap(axeProblem);
}

function countViolations(results: CaseResult[]): number {
  return results.reduce((n, result) => {
    const attachment = result.attachments.find((a) => a.name === 'axe-results');
    return n + ((attachment && readAxe(attachment)?.violations.length) || 0);
  }, 0);
}

/** Baseline images Playwright wrote that aren't committed yet. */
export function newBaselines(root: string): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--others', '--exclude-standard', '--', 'tests/e2e'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  return out.split('\0').filter((file) => /-snapshots\/[^/]+\.png$/.test(file));
}

export interface BrowserIo {
  root: string;
  env: NodeJS.ProcessEnv;
  /** The operating system, as process.platform names it. */
  platform: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: CliRunner;
}

type Outcome = { value: string; problems: string[]; metrics: object } | { skipped: string };

const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';
const ENGINE_LIST = ENGINES.join(', ');
const projects = ENGINES.map((engine) => `--project=e2e-${engine}`);

function runSpec(io: BrowserIo, gate: string, spec: string, extra: string[]) {
  const json = join(io.root, 'reports', 'playwright', `${gate}.json`);
  rmSync(json, { force: true });
  const env = {
    PLAYWRIGHT_BROWSERS_PATH: join(io.root, BROWSERS_DIR),
    PLAYWRIGHT_JSON_OUTPUT_FILE: json,
  };
  const status = io.run(
    io.root,
    PLAYWRIGHT,
    ['test', spec, ...projects, ...extra, '--reporter=list,json'],
    env,
  );
  const report: PlaywrightReport | null = existsSync(json)
    ? JSON.parse(readFileSync(json, 'utf8'))
    : null;
  return { status, report };
}

function runProblems(status: number, report: PlaywrightReport, titles: string[]): string[] {
  const runs = testRuns(report);
  const problems = [
    ...reportProblems('e2e', report, runs),
    ...engineProblems('e2e', runs, { titles }),
  ];
  if (status !== 0 && problems.length === 0)
    problems.push(`Playwright exited with code ${status}.`);
  return problems;
}

function a11y(io: BrowserIo): Outcome {
  const cases = browserCases(join(io.root, 'dist'));
  const pages = cases.length / (THEMES.length * WIDTHS.length);
  const where = `on ${pages} page(s), light and dark, 375 and 1280 px, in ${ENGINE_LIST}`;
  const { status, report } = runSpec(io, 'a11y', A11Y_SPEC, []);
  if (!report) {
    const problems = [`Playwright wrote no JSON report (exit code ${status}).`];
    return { value: `axe did not run ${where}`, problems, metrics: {} };
  }
  const results = caseResults(report);
  const violations = countViolations(results);
  const problems = [
    ...axeProblems(results),
    ...runProblems(
      status,
      report,
      cases.map((c) => c.title),
    ),
  ];
  const checks = cases.length * ENGINES.length;
  return {
    value: `${violations} axe violations ${where}`,
    problems,
    metrics: { pages, checks, violations },
  };
}

/** Copies the baselines Playwright wrote into reports/, for committing, and returns their paths. */
function keepNewBaselines(io: BrowserIo): string[] {
  const created = newBaselines(io.root);
  for (const file of created) cpSync(join(io.root, file), join(io.root, NEW_BASELINES_DIR, file));
  return created;
}

function missingProblem(created: string[]): string[] {
  if (created.length === 0) return [];
  return [
    `${created.length} baseline(s) didn't exist. Playwright wrote them; download ${NEW_BASELINES_DIR}/ from this run's report and commit them: ${created.join(', ')}`,
  ];
}

function visualVerdict(missing: number, problems: number): string {
  if (missing > 0) return `${missing} baseline(s) missing`;
  return problems > 0 ? "don't all match their baselines" : 'match their baselines';
}

function visual(io: BrowserIo): Outcome {
  if (io.platform !== 'linux') {
    return {
      skipped: `visual baselines are made on Linux in CI (ADR-0009); this is ${io.platform}.`,
    };
  }
  const cases = browserCases(join(io.root, 'dist'));
  const pages = cases.length / (THEMES.length * WIDTHS.length);
  rmSync(join(io.root, NEW_BASELINES_DIR), { recursive: true, force: true });
  const { status, report } = runSpec(io, 'visual', VISUAL_SPEC, ['--update-snapshots=missing']);
  const created = keepNewBaselines(io);
  const titles = cases.map((c) => c.title);
  const problems = report
    ? [
        ...missingProblem(created),
        ...(created.length > 0 ? [] : runProblems(status, report, titles)),
      ]
    : [`Playwright wrote no JSON report (exit code ${status}).`, ...missingProblem(created)];
  const metrics = {
    pages,
    screenshots: cases.length * ENGINES.length,
    newBaselines: created.length,
  };
  const where = `${pages} page(s), light and dark, 375 and 1280 px, in ${ENGINE_LIST}`;
  const value = `${where} ${visualVerdict(created.length, problems.length)}`;
  return { value, problems, metrics };
}

const GATES = { a11y, visual };

function outcomeOf(command: 'a11y' | 'visual', io: BrowserIo): Outcome {
  try {
    return GATES[command](io);
  } catch (err) {
    return {
      value: 'could not run',
      problems: [err instanceof Error ? err.message : String(err)],
      metrics: {},
    };
  }
}

/** Runs one gate. Returns the exit code: 0 pass or skip, 1 fail, 2 usage. */
export function browserGate(command: string | undefined, io: BrowserIo): number {
  if (command !== 'a11y' && command !== 'visual') {
    io.write('usage: node gates/scripts/browser-gate.ts <a11y|visual>\n');
    return 2;
  }
  const outcome = outcomeOf(command, io);
  if ('skipped' in outcome) {
    io.write(`\n${command}: SKIP. ${outcome.skipped}\n`);
    if (io.resultFile) writeFileSync(io.resultFile, JSON.stringify(outcome, null, 2));
    return 0;
  }
  const { value, problems } = outcome;
  const lines = [`\n${command}: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  io.write(`${[...lines, ...problems.map((p) => `  - ${p}`)].join('\n')}\n`);
  if (io.resultFile) writeFileSync(io.resultFile, JSON.stringify(outcome, null, 2));
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = browserGate(process.argv[2], {
    root: process.cwd(),
    env: process.env,
    platform: process.platform,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runCli,
  });
}
