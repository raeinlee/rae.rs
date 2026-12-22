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
//   allowing visual.pixelDiff (gates/thresholds.json). It runs on a build made from mock content
//   only, in a clean copy (mock-build.ts, ADR-0066), so the owner's words never change a
//   baseline; its pages are that build's, and dist/ is left alone. Baselines are made on Linux in CI, so
//   G-VIS's manifest limits it to Linux and the runner skips it elsewhere (ADR-0015). A missing
//   baseline fails the gate; Playwright writes it, and the gate copies it into reports/ to be
//   downloaded and committed.
//   For a proven cosmetic change, G-VIS compares only the views the impact decision names, still
//   in every engine, theme and width (impact.ts, ADR-0116). It hands the spec the same views in
//   VISUAL_VIEWS, judges the run against the same cases, and records them in its result, which
//   the merge holds to the decision. G-A11Y always hands its spec an empty VISUAL_VIEWS: every view.

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, pageKey, viewMatches } from './impact.ts';
import { mockOnlyBuild } from './mock-build.ts';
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
import { removeCopies } from './repro.ts';
import { pageRoutes } from './routes.ts';
import { limit, readThresholds } from './thresholds.ts';

export const A11Y_SPEC = 'tests/e2e/a11y.spec.ts';
export const VISUAL_SPEC = 'tests/e2e/visual.spec.ts';
export const NEW_BASELINES_DIR = 'reports/playwright/new-baselines';
/** No page has this address, so the host answers it with the not-found page. */
export const NOT_FOUND_ADDRESS = '/no-page-at-this-address/';
/** The views G-VIS's spec screenshots, as a pattern over page names; empty for every view. */
export const VISUAL_VIEWS = 'VISUAL_VIEWS';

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

/**
 * Every page in dist/, in each theme, at each width; with `views`, only the pages it names. The
 * gates always pass `views`; the specs take it from VISUAL_VIEWS, which the gates set.
 */
export function browserCases(
  dist: string,
  views: string | null = process.env[VISUAL_VIEWS] || null,
): BrowserCase[] {
  const routes = pageRoutes(dist).filter(
    (route) => views === null || viewMatches(views, pageKey(route.url)),
  );
  return routes.flatMap((route) =>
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

/** Baseline images in the mock build's copy (`dir`) that the repository doesn't commit. */
export function newBaselines(root: string, dir: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--', 'tests/e2e'], {
    cwd: root,
    encoding: 'utf8',
  });
  const committed = new Set(out.split('\0'));
  if (!existsSync(join(dir, 'tests/e2e'))) return [];
  return readdirSync(join(dir, 'tests/e2e'), { recursive: true, encoding: 'utf8' })
    .map((file) => `tests/e2e/${file.split('\\').join('/')}`)
    .filter((file) => /-snapshots\/[^/]+\.png$/.test(file) && !committed.has(file))
    .sort();
}

export interface BrowserIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: CliRunner;
  /** Builds the site from mock content only and returns the folder holding it (G-VIS). */
  mockBuild: (root: string) => string;
  /** The views G-VIS compares; by default the impact decision's for `root` and `env` (null: every view). */
  visualViews?: () => string | null;
}

type Outcome = { value: string; problems: string[]; metrics: object; selection?: object };

const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';
const ENGINE_LIST = ENGINES.join(', ');
const projects = ENGINES.map((engine) => `--project=e2e-${engine}`);

/** Runs one spec in the three e2e projects, in `cwd`, and reads Playwright's JSON report. */
export function runSpec(
  io: Pick<BrowserIo, 'root' | 'run'>,
  gate: string,
  spec: string,
  extra: string[],
  cwd = io.root,
  more: Record<string, string> = {},
) {
  const json = join(io.root, 'reports', 'playwright', `${gate}.json`);
  rmSync(json, { force: true });
  const env = {
    PLAYWRIGHT_BROWSERS_PATH: join(io.root, BROWSERS_DIR),
    PLAYWRIGHT_JSON_OUTPUT_FILE: json,
    ...more,
  };
  const status = io.run(
    cwd,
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
  const cases = browserCases(join(io.root, 'dist'), null);
  const pages = cases.length / (THEMES.length * WIDTHS.length);
  const where = `on ${pages} page(s), light and dark, 375 and 1280 px, in ${ENGINE_LIST}`;
  const { status, report } = runSpec(io, 'a11y', A11Y_SPEC, [], io.root, { [VISUAL_VIEWS]: '' });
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

/**
 * Copies the baselines Playwright wrote in the copy into reports/, for committing, and into the
 * working tree, as Playwright would have; returns their paths.
 */
function keepNewBaselines(io: BrowserIo, dir: string): string[] {
  const created = newBaselines(io.root, dir);
  for (const file of created) {
    for (const to of [join(io.root, NEW_BASELINES_DIR, file), join(io.root, file)]) {
      mkdirSync(dirname(to), { recursive: true });
      cpSync(join(dir, file), to);
    }
  }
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
  rmSync(join(io.root, NEW_BASELINES_DIR), { recursive: true, force: true });
  const dir = io.mockBuild(io.root);
  try {
    return compare(io, dir);
  } finally {
    removeCopies([dir]);
  }
}

/** Runs the visual spec in the mock build's copy, which serves and screenshots its dist/. */
function compare(io: BrowserIo, dir: string): Outcome {
  const views = io.visualViews ? io.visualViews() : decide(io.root, io.env).visualViews;
  const cases = browserCases(join(dir, 'dist'), views);
  const perPage = THEMES.length * WIDTHS.length;
  const pages = cases.length / perPage;
  const all = browserCases(join(dir, 'dist'), null).length / perPage;
  if (views !== null && pages === 0) {
    const problems = [
      `the views matching ${views} select no page of the build, so none was compared.`,
    ];
    return { value: 'no view selected', problems, metrics: {}, selection: { views } };
  }
  const update = ['--update-snapshots=missing'];
  const env = { [VISUAL_VIEWS]: views ?? '' };
  const { status, report } = runSpec(io, 'visual', VISUAL_SPEC, update, dir, env);
  const created = keepNewBaselines(io, dir);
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
  const some = views === null ? `${pages}` : `${pages} of ${all}`;
  const which = views === null ? '' : ` (the views matching ${views})`;
  const where = `${some} page(s) of the mock-only build${which}, light and dark, 375 and 1280 px, in ${ENGINE_LIST}`;
  const value = `${where} ${visualVerdict(created.length, problems.length)}`;
  return { value, problems, metrics, ...(views === null ? {} : { selection: { views } }) };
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

/** Runs one gate. Returns the exit code: 0 pass, 1 fail, 2 usage. */
export function browserGate(command: string | undefined, io: BrowserIo): number {
  if (command !== 'a11y' && command !== 'visual') {
    io.write('usage: node gates/scripts/browser-gate.ts <a11y|visual>\n');
    return 2;
  }
  const outcome = outcomeOf(command, io);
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
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runCli,
    mockBuild: mockOnlyBuild,
  });
}
