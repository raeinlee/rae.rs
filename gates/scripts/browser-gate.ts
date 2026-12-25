// Browser checks on every page of the built site: G-A11Y. Owner-controlled (whitepaper §2.4, §6.1;
// ADR-0009).
//
//   node gates/scripts/browser-gate.ts a11y     G-A11Y; writes $GATE_RESULT
//
// It checks every page in dist/, in the light and dark themes, at 375 and 1280 px, in Chromium,
// Firefox and WebKit. The spec builds its tests from browserCases(), so the gate knows exactly
// which tests must have run and passed. tests/e2e/a11y.spec.ts runs axe and attaches its results.
// The gate reads them: no violation, and no rule left out. G-FIT (fit.ts) shares runSpec() and
// the result checks.
//
// Left over from G-VIS (removed, ADR-0129), because tests/e2e/visual.spec.ts still uses them:
// maxDiffRatio(), screenshotName() and BrowserCase.screenshot. No gate uses them. They go once that
// spec is deleted (docs/plan.md, M3 build order).

import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BROWSERS_DIR,
  type CliRunner,
  ENGINES,
  engineProblems,
  type PlaywrightReport,
  parallelArgs,
  reportProblems,
  runCli,
  testRuns,
} from './playwright-gate.ts';
import { pageRoutes } from './routes.ts';
import { limit, readThresholds } from './thresholds.ts';

export const A11Y_SPEC = 'tests/e2e/a11y.spec.ts';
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
  /** The screenshot's file name in visual.spec.ts, without Playwright's suffix; a leftover. */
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

export interface BrowserIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: CliRunner;
}

type Outcome = { value: string; problems: string[]; metrics: object };

const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';
const ENGINE_LIST = ENGINES.join(', ');
const projects = ENGINES.map((engine) => `--project=e2e-${engine}`);

/** Runs one spec in the three e2e projects and reads Playwright's JSON report. */
export function runSpec(
  io: Pick<BrowserIo, 'root' | 'run'>,
  gate: string,
  spec: string,
  extra: string[],
) {
  const json = join(io.root, 'reports', 'playwright', `${gate}.json`);
  rmSync(json, { force: true });
  const env = {
    PLAYWRIGHT_BROWSERS_PATH: join(io.root, BROWSERS_DIR),
    PLAYWRIGHT_JSON_OUTPUT_FILE: json,
  };
  const status = io.run(
    io.root,
    PLAYWRIGHT,
    ['test', spec, ...projects, ...extra, ...parallelArgs(), '--reporter=list,json'],
    env,
  );
  const report: PlaywrightReport | null = existsSync(json)
    ? JSON.parse(readFileSync(json, 'utf8'))
    : null;
  return { status, report };
}

/** Problems with a run: errors, and tests that failed, were skipped or didn't run. */
export function runProblems(status: number, report: PlaywrightReport, titles: string[]): string[] {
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

function outcomeOf(io: BrowserIo): Outcome {
  try {
    return a11y(io);
  } catch (err) {
    return {
      value: 'could not run',
      problems: [err instanceof Error ? err.message : String(err)],
      metrics: {},
    };
  }
}

/** Runs G-A11Y. Returns the exit code: 0 pass, 1 fail, 2 usage. */
export function browserGate(command: string | undefined, io: BrowserIo): number {
  if (command !== 'a11y') {
    io.write('usage: node gates/scripts/browser-gate.ts a11y\n');
    return 2;
  }
  const outcome = outcomeOf(io);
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
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runCli,
  });
}
