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
// Under the publish profile it runs in Chromium only, and leaves out the pages a publication didn't
// change (publication.ts; Q12 in docs/plan.md, ADR-0152).

import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BROWSERS_DIR,
  type CliRunner,
  ENGINES,
  engineProblems,
  type PlaywrightReport,
  pageEngines,
  parallelArgs,
  reportProblems,
  runCli,
  testRuns,
} from './playwright-gate.ts';
import { type Publication, publicationIn, type Unchanged, unchangedPages } from './publication.ts';
import { pageRoutes } from './routes.ts';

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
}

/**
 * Every page in dist/, in each theme, at each width, but those a publication left unchanged. The
 * spec passes no publication, so the gate and the spec read the same one from the environment.
 */
export function browserCases(
  dist: string,
  publication: Publication | undefined = publicationIn(process.env),
): BrowserCase[] {
  const unchanged = publication ? unchangedPages(publication).files : new Set<string>();
  const routes = pageRoutes(dist).filter((route) => !unchanged.has(route.file));
  return routes.flatMap((route) =>
    THEMES.flatMap((theme) =>
      WIDTHS.map((width) => ({
        title: `${route.url} ${theme} ${width}px`,
        address: route.kind === 'not-found' ? NOT_FOUND_ADDRESS : route.url,
        theme,
        width,
      })),
    ),
  );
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
  /** The candidate to check, under the publish profile. */
  publication?: Publication | undefined;
}

type Outcome = { value: string; problems: string[]; metrics: object };

const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';

/** Runs one spec in the e2e project of each engine and reads Playwright's JSON report. */
export function runSpec(
  io: Pick<BrowserIo, 'root' | 'run' | 'publication'>,
  gate: string,
  spec: string,
  extra: string[],
) {
  const engines = pageEngines(io.publication !== undefined);
  const projects = engines.map((engine) => `--project=e2e-${engine}`);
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
  return { status, report, engines };
}

/** Problems with a run: errors, and tests that failed, were skipped or didn't run. */
export function runProblems(
  status: number,
  report: PlaywrightReport,
  titles: string[],
  engines: readonly string[] = ENGINES,
): string[] {
  const runs = testRuns(report);
  const problems = [
    ...reportProblems('e2e', report, runs, engines),
    ...engineProblems('e2e', runs, { titles }, engines),
  ];
  if (status !== 0 && problems.length === 0)
    problems.push(`Playwright exited with code ${status}.`);
  return problems;
}

/** Which pages a publication's check left out, or why it left out none. */
const leftOut = ({ files, every }: Unchanged): string =>
  every === undefined ? `; ${files.size} unchanged page(s) left out` : `; every page: ${every}`;

function a11y(io: BrowserIo): Outcome {
  const { publication } = io;
  const cases = browserCases(join(io.root, 'dist'), publication);
  const pages = cases.length / (THEMES.length * WIDTHS.length);
  const { status, report, engines } = runSpec(io, 'a11y', A11Y_SPEC, []);
  const scope = publication ? leftOut(unchangedPages(publication)) : '';
  const where = `on ${pages} page(s), light and dark, 375 and 1280 px, in ${engines.join(', ')}${scope}`;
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
      engines,
    ),
  ];
  const checks = cases.length * engines.length;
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
    publication: publicationIn(process.env),
  });
}
