// Gates that run Playwright against the built site: G-BDD and G-NOJS now; the browser install for
// G-A11Y and G-VIS from S0.4b. Owner-controlled (whitepaper §2.4, §6.1; ADR-0008).
//
//   node gates/scripts/playwright-gate.ts install   browsers into .cache/tools/ms-playwright
//   node gates/scripts/playwright-gate.ts bdd       G-BDD; writes $GATE_RESULT
//   node gates/scripts/playwright-gate.ts nojs      G-NOJS; writes $GATE_RESULT
//
// playwright.config.ts is not owner-controlled, so the gates judge results, not settings. They
// fail unless every engine in ENGINES ran and passed:
// - G-BDD: every scenario in features/ (each Gherkin pickle), with no tag that makes
//   playwright-bdd skip, focus or expect a failure;
// - G-NOJS: tests/e2e/nojs.spec.ts once for every page in dist/, each test named by its address.

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { pageRoutes } from './routes.ts';

/** The three engines §6.1 names. A project per engine and gate: bdd-chromium, e2e-webkit, … */
export const ENGINES = ['chromium', 'firefox', 'webkit'] as const;
export const BROWSERS_DIR = '.cache/tools/ms-playwright';
export const NOJS_SPEC = 'tests/e2e/nojs.spec.ts';

/** playwright-bdd tags that skip a scenario, run it alone, or expect it to fail (ADR-0004). */
const FORBIDDEN_TAGS = ['@skip', '@fixme', '@only', '@fail'];

/** One test result in Playwright's JSON report. */
export interface TestRun {
  title: string;
  project: string;
  /** "expected" means it passed (or failed as declared, which the tag check rules out). */
  status: string;
}

interface Spec {
  title: string;
  tests: { projectName: string; status: string }[];
}
interface Suite {
  specs?: Spec[];
  suites?: Suite[];
}
/** The parts of Playwright's JSON report the gates read. */
export interface PlaywrightReport {
  suites?: Suite[];
  errors?: { message?: string }[];
}

/** Every test result in a report. */
export function testRuns(report: PlaywrightReport): TestRun[] {
  const walk = (suite: Suite): TestRun[] => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => ({ title: spec.title, project: t.projectName, status: t.status })),
    ),
    ...(suite.suites ?? []).flatMap(walk),
  ];
  return (report.suites ?? []).flatMap(walk);
}

export interface Scenario {
  file: string;
  name: string;
  tags: string[];
}

/** Every scenario that runs (Gherkin pickles) in the feature files under features/. */
export function scenariosIn(root: string): { scenarios: Scenario[]; problems: string[] } {
  const dir = join(root, 'features');
  const files = existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((path) => path.endsWith('.feature'))
        .map((path) => `features/${path.split('\\').join('/')}`)
        .sort()
    : [];
  const problems: string[] = [];
  const scenarios = files.flatMap((file) => {
    let next = 0;
    const newId = () => String(next++);
    try {
      const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
      const doc = parser.parse(readFileSync(join(root, file), 'utf8'));
      return compile(doc, file, newId).map((p) => ({
        file,
        name: p.name,
        tags: p.tags.map((t) => t.name),
      }));
    } catch (err) {
      problems.push(
        `${file} is not valid Gherkin: ${err instanceof Error ? err.message : String(err)}`,
      );
      return [];
    }
  });
  return { scenarios, problems };
}

/** Scenarios carrying a tag that would keep them from running as normal passing tests. */
export function forbiddenTags(scenarios: Scenario[]): string[] {
  return scenarios.flatMap(({ file, name, tags }) =>
    tags
      .filter((tag) => FORBIDDEN_TAGS.includes(tag.toLowerCase()))
      .map(
        (tag) =>
          `${file}: "${name}" is tagged ${tag}. Every scenario must run and pass (ADR-0008).`,
      ),
  );
}

const listEngines = () => ENGINES.join(', ');

/**
 * What each engine's project must have run: these test titles exactly, or this many tests. Scenario
 * outline rows get titles of their own in playwright-bdd, so G-BDD compares counts.
 */
export type Expected = { titles: string[] } | { count: number };

function mismatch(project: string, titles: string[], expected: Expected): string[] {
  if ('count' in expected) {
    return titles.length === expected.count
      ? []
      : [`${project}: ran ${titles.length} test(s), expected ${expected.count}.`];
  }
  const wanted = [...expected.titles].sort();
  if (JSON.stringify([...titles].sort()) === JSON.stringify(wanted)) return [];
  return [
    `${project}: ran ${titles.length} test(s), expected ${wanted.length}: ${wanted.join(', ') || 'none'}.`,
  ];
}

/** Each engine's project must hold exactly the expected tests, every one passed. */
export function engineProblems(prefix: string, runs: TestRun[], expected: Expected): string[] {
  return ENGINES.flatMap((engine) => {
    const project = `${prefix}-${engine}`;
    const mine = runs.filter((run) => run.project === project);
    const failed = mine
      .filter((run) => run.status !== 'expected')
      .map(
        (run) =>
          `${project}: "${run.title}" ${run.status === 'skipped' ? 'was skipped' : 'failed'}.`,
      );
    return [
      ...failed,
      ...mismatch(
        project,
        mine.map((run) => run.title),
        expected,
      ),
    ];
  });
}

/** Problems with the run itself: errors outside tests, and projects that aren't for an engine. */
export function reportProblems(
  prefix: string,
  report: PlaywrightReport,
  runs: TestRun[],
): string[] {
  const errors = (report.errors ?? []).map(
    (e) => `Playwright: ${(e.message ?? '').split('\n')[0]}`,
  );
  const allowed = new Set(ENGINES.map((engine) => `${prefix}-${engine}`));
  const strays = [...new Set(runs.map((run) => run.project))]
    .filter((project) => !allowed.has(project))
    .map((project) => `ran in project "${project}", which is not one of ${listEngines()}.`);
  return [...errors, ...strays];
}

/** How a gate runs a Node CLI from the repo: script path relative to the root, args, extra env. */
export type CliRunner = (
  root: string,
  script: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) => number;

export const runCli: CliRunner = (root, script, args, env) => {
  const out = spawnSync(process.execPath, [join(root, script), ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  // A null status means the process was killed by a signal.
  return out.status ?? 1;
};

export interface PlaywrightIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: CliRunner;
}

const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';
const BDDGEN = 'node_modules/playwright-bdd/dist/cli/index.js';

const browsersEnv = (root: string) => ({ PLAYWRIGHT_BROWSERS_PATH: join(root, BROWSERS_DIR) });

/** Installs the three engines. On Linux in CI, their system libraries too. */
function install(io: PlaywrightIo): number {
  const deps = process.platform === 'linux' && io.env.CI === 'true' ? ['--with-deps'] : [];
  return io.run(io.root, PLAYWRIGHT, ['install', ...deps, ...ENGINES], browsersEnv(io.root));
}

/** Runs Playwright for one gate with a JSON report, and reads the report back. */
function runPlaywright(io: PlaywrightIo, gate: string, args: string[]) {
  const json = join(io.root, 'reports', 'playwright', `${gate}.json`);
  rmSync(json, { force: true });
  const env = { ...browsersEnv(io.root), PLAYWRIGHT_JSON_OUTPUT_FILE: json };
  const status = io.run(io.root, PLAYWRIGHT, ['test', ...args, '--reporter=list,json'], env);
  const report: PlaywrightReport | null = existsSync(json)
    ? JSON.parse(readFileSync(json, 'utf8'))
    : null;
  return { status, report };
}

const projectArgs = (prefix: string) => ENGINES.map((engine) => `--project=${prefix}-${engine}`);

function judge(
  prefix: string,
  status: number,
  report: PlaywrightReport | null,
  expected: Expected,
) {
  if (!report) return [`Playwright wrote no JSON report (exit code ${status}).`];
  const runs = testRuns(report);
  const problems = [
    ...reportProblems(prefix, report, runs),
    ...engineProblems(prefix, runs, expected),
  ];
  if (status !== 0 && problems.length === 0)
    problems.push(`Playwright exited with code ${status}.`);
  return problems;
}

function bdd(io: PlaywrightIo): { value: string; problems: string[]; metrics: object } {
  const { scenarios, problems } = scenariosIn(io.root);
  if (scenarios.length === 0) problems.push('features/ holds no scenario.');
  problems.push(...forbiddenTags(scenarios));
  if (io.run(io.root, BDDGEN, [], {}) !== 0) problems.push('bddgen could not generate the tests.');
  const { status, report } = runPlaywright(io, 'bdd', projectArgs('bdd'));
  problems.push(...judge('bdd', status, report, { count: scenarios.length }));
  const value = `${scenarios.length} scenario(s) in ${listEngines()}`;
  return { value, problems, metrics: { scenarios: scenarios.length, engines: ENGINES.length } };
}

function nojs(io: PlaywrightIo): { value: string; problems: string[]; metrics: object } {
  const routes = pageRoutes(join(io.root, 'dist')).map((route) => route.url);
  const { status, report } = runPlaywright(io, 'nojs', [NOJS_SPEC, ...projectArgs('e2e')]);
  const problems = judge('e2e', status, report, { titles: routes });
  const value = `${routes.length} page(s) without JavaScript in ${listEngines()}`;
  return { value, problems, metrics: { pages: routes.length, engines: ENGINES.length, routes } };
}

const GATES = { bdd, nojs };

/** Runs one gate, or installs the browsers. Returns the exit code: 0 pass, 1 fail, 2 usage. */
export function playwrightGate(command: string | undefined, io: PlaywrightIo): number {
  if (command === 'install') return install(io);
  if (command !== 'bdd' && command !== 'nojs') {
    io.write('usage: node gates/scripts/playwright-gate.ts <install|bdd|nojs>\n');
    return 2;
  }
  let outcome: { value: string; problems: string[]; metrics: object };
  try {
    outcome = GATES[command](io);
  } catch (err) {
    outcome = {
      value: 'could not run',
      problems: [err instanceof Error ? err.message : String(err)],
      metrics: {},
    };
  }
  const { value, problems, metrics } = outcome;
  const lines = [`\n${command}: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  io.write(`${[...lines, ...problems.map((p) => `  - ${p}`)].join('\n')}\n`);
  if (io.resultFile)
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, problems }, null, 2));
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = playwrightGate(process.argv[2], {
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runCli,
  });
}
