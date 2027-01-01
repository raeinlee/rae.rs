// Gates that run Playwright against the built site: G-BDD and G-NOJS now; the browser install for
// G-A11Y and G-FIT. Owner-controlled (whitepaper §2.4, §6.1; ADR-0008).
//
//   node gates/scripts/playwright-gate.ts install   browsers into .cache/tools/ms-playwright
//   node gates/scripts/playwright-gate.ts bdd       G-BDD; writes $GATE_RESULT
//   node gates/scripts/playwright-gate.ts nojs      G-NOJS; writes $GATE_RESULT
//
// playwright.config.ts is not owner-controlled, so the gates judge results, not settings. They
// fail unless every engine in ENGINES ran and passed:
// - G-BDD: every scenario in features/ (each Gherkin pickle), with no tag that makes
//   playwright-bdd skip, focus or expect a failure. A scenario that opens no browser (tagged
//   @harness, or listed in ONE_ENGINE_SCENARIOS) runs in Chromium only (ADR-0059): Playwright
//   runs every scenario in Chromium, then the others in Firefox and WebKit;
// - G-NOJS: tests/e2e/nojs.spec.ts once for every page in dist/, each test named by its address.
//
// CI splits G-BDD into one job per engine (ADR-0089), the way it splits G-SELF: with
// BDD_ENGINES=<engine,...> a run covers only the engines it names, and judges only those, and its
// result records the selection. The merge of CI's reports (merge-reports.ts) checks that each
// engine ran in exactly one job. Without the variable, or with it empty, G-BDD runs every engine,
// as a local run does.
//
// In G-SELF's patch runs, and only there, G-BDD stops at its first failure (ADR-0091): G-SELF sets
// STOP_AT_FIRST_FAILURE=1, and G-BDD passes --max-failures=1 to Playwright and starts no further
// engine once one run has failed. A run cut short also ran fewer scenarios than its engines must,
// so it fails anyway: stopping early can make a failing G-BDD fail sooner, never pass.

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { PUBLISH_PROFILE } from './publication.ts';
import { pageRoutes } from './routes.ts';

/** The three engines §6.1 names. A project per engine and gate: bdd-chromium, e2e-webkit, … */
export const ENGINES = ['chromium', 'firefox', 'webkit'] as const;
export const BROWSERS_DIR = '.cache/tools/ms-playwright';
export const NOJS_SPEC = 'tests/e2e/nojs.spec.ts';

/**
 * Where scenarios that open no browser run (ADR-0059). Running them in another engine runs the
 * same Node code again: they build the site or run the harness, and never load a page.
 */
export const ONE_ENGINE = 'chromium';
/** Every scenario with this tag drives the harness in a temporary repository, never a browser. */
export const ONE_ENGINE_TAG = '@harness';
/**
 * Scenarios whose steps only build the site, and read the build's exit code, output and files.
 * A scenario is listed only if none of its steps takes a fixture that opens a page (ADR-0098); the
 * gate's tests check both that and that each listed scenario exists.
 */
export const ONE_ENGINE_SCENARIOS: { file: string; feature: string; name: string }[] = [
  {
    file: 'features/content/collections.feature',
    feature: 'Content collections',
    name: 'A post summary longer than 160 characters fails the build',
  },
  {
    file: 'features/content/collections.feature',
    feature: 'Content collections',
    name: 'A redacted work entry without a descriptor fails the build',
  },
  {
    file: 'features/content/collections.feature',
    feature: 'Content collections',
    name: 'The mock content builds',
  },
  {
    file: 'features/content/mock-content.feature',
    feature: 'Mock content',
    name: 'A production build without site.yml fails, naming it',
  },
  {
    file: 'features/content/mock-content.feature',
    feature: 'Mock content',
    name: 'A production build with a mock post fails, naming it',
  },
  {
    file: 'features/content/dates.feature',
    feature: 'Dates are days that exist',
    name: 'A date that does not exist stops the build',
  },
  {
    file: 'features/content/drafts.feature',
    feature: 'Drafts stay unpublished',
    name: "A post that doesn't say whether it is a draft is published",
  },
  {
    file: 'features/content/inline-math.feature',
    feature: 'Inline maths that reads like two prices stops the build',
    name: 'Inline maths followed directly by a digit stops the build',
  },
  {
    file: 'features/content/redaction-elsewhere.feature',
    feature: 'A redacted name stops the build wherever it is written',
    name: 'A redacted name in any other document stops the build',
  },
  {
    file: 'features/content/redaction.feature',
    feature: 'Redacted organisations stay redacted',
    name: "A redacted name in the entry's own fields stops the build",
  },
  {
    file: 'features/content/redaction.feature',
    feature: 'Redacted organisations stay redacted',
    name: "A redacted name in the entry's file name stops the build",
  },
  {
    file: 'features/publication/private-preview.feature',
    feature: 'Private preview of drafts',
    name: 'Another path or host answers 404 without saying whether a page exists',
  },
  {
    file: 'features/publication/private-preview.feature',
    feature: 'Private preview of drafts',
    name: "A draft's document equals the one production would publish",
  },
  {
    file: 'features/publication/private-preview.feature',
    feature: 'Private preview of drafts',
    name: 'A private build that could reach the network refuses to run',
  },
  {
    file: 'features/site/reproducible-build.feature',
    feature: 'Reproducible build',
    name: 'Two clean builds of the same commit are byte-identical',
  },
];

/**
 * How Playwright spreads a gate's tests (ADR-0060): one worker per CPU of the machine it runs on,
 * and every test, not only every file, free to run on any worker. Set here, not in
 * playwright.config.ts, so it is locked with the gates. It changes when tests run, never which.
 */
export const parallelArgs = (): string[] => [
  `--workers=${availableParallelism()}`,
  '--fully-parallel',
];

/** Names the engines one G-BDD run covers, comma-separated; unset or empty means all (ADR-0089). */
export const BDD_ENGINES = 'BDD_ENGINES';

/**
 * Set to 1 by G-SELF on its patch runs only, never on its control run (ADR-0091). Read here, not in
 * playwright.config.ts, so it is locked with the gates.
 */
export const STOP_AT_FIRST_FAILURE = 'SELFTEST_STOP_AT_FIRST_FAILURE';

/** The engines BDD_ENGINES selects, in ENGINES order, and whether it selected any at all. */
export function readEngines(env: NodeJS.ProcessEnv): {
  engines: string[];
  selected: boolean;
  problem: string | null;
} {
  const names = (env[BDD_ENGINES] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  if (names.length === 0) return { engines: [...ENGINES], selected: false, problem: null };
  const unknown = names.find((name) => !(ENGINES as readonly string[]).includes(name));
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  const problem =
    unknown !== undefined
      ? `${BDD_ENGINES} names "${unknown}", which is not one of ${listEngines()}.`
      : twice !== undefined
        ? `${BDD_ENGINES} names "${twice}" twice.`
        : null;
  return { engines: ENGINES.filter((e) => names.includes(e)), selected: true, problem };
}

/** The engines a page check runs in: under the publish profile, Chromium alone (§6.1, ADR-0152). */
export const pageEngines = (publishing: boolean): readonly string[] =>
  publishing ? ['chromium'] : ENGINES;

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
  /** The name of the feature the scenario belongs to. */
  feature: string;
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
      const feature = doc.feature?.name ?? '';
      return compile(doc, file, newId).map((p) => ({
        file,
        feature,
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

const listEngines = (engines: readonly string[] = ENGINES) => engines.join(', ');

/** Whether a scenario opens no browser, so it runs in ONE_ENGINE only. */
export const opensNoBrowser = (s: Scenario) =>
  s.tags.includes(ONE_ENGINE_TAG) ||
  ONE_ENGINE_SCENARIOS.some(
    (l) => l.file === s.file && l.feature === s.feature && l.name === s.name,
  );

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A pattern for Playwright's --grep-invert that matches exactly these scenarios. Playwright
 * matches it against the test's title path, joined by spaces, then its tags: so a listed scenario
 * is its feature and its name, followed by the end or a tag.
 */
export function oneEngineGrep(scenarios: Scenario[]): string {
  const named = scenarios
    .filter((s) => !s.tags.includes(ONE_ENGINE_TAG))
    .map((s) => `(?:^| )${escapeRegExp(`${s.feature} ${s.name}`)}(?:$| @)`);
  return [`(?:^| )${ONE_ENGINE_TAG}(?:$| )`, ...named].join('|');
}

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

/**
 * Each engine's project must hold exactly the expected tests, every one passed. `expected` may
 * differ by engine. `engines` are the engines the runs covered: all of them unless a part.
 */
export function engineProblems(
  prefix: string,
  runs: TestRun[],
  expected: Expected | ((engine: string) => Expected),
  engines: readonly string[] = ENGINES,
): string[] {
  return engines.flatMap((engine) => {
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
        typeof expected === 'function' ? expected(engine) : expected,
      ),
    ];
  });
}

/**
 * Problems with the run itself: errors outside tests, and projects that aren't for one of the
 * engines the run covers.
 */
export function reportProblems(
  prefix: string,
  report: PlaywrightReport,
  runs: TestRun[],
  engines: readonly string[] = ENGINES,
): string[] {
  const errors = (report.errors ?? []).map(
    (e) => `Playwright: ${(e.message ?? '').split('\n')[0]}`,
  );
  const allowed = new Set(engines.map((engine) => `${prefix}-${engine}`));
  const strays = [...new Set(runs.map((run) => run.project))]
    .filter((project) => !allowed.has(project))
    .map((project) => `ran in project "${project}", which is not one of ${listEngines(engines)}.`);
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

/** Set by the CI image (ADR-0086) to the Playwright version its system libraries are for. */
export const IMAGE_PLAYWRIGHT = 'RS_RAE_CI_PLAYWRIGHT';

const INSTALLED_PLAYWRIGHT = 'node_modules/@playwright/test/package.json';
const REBUILD =
  'Run the ci-image workflow on master and pin the digest it prints in a gate-change PR (ADR-0086).';

/**
 * Why the CI image doesn't fit this checkout, if it doesn't: its variable must name an exact
 * version, equal to the version of the Playwright that is installed (not package.json's range).
 */
function imageProblem(root: string, image: string): string | undefined {
  if (!/^\d+\.\d+\.\d+$/.test(image))
    return `${IMAGE_PLAYWRIGHT} is "${image}", not an exact version such as 1.2.3. ${REBUILD}`;
  let installed: unknown;
  try {
    installed = JSON.parse(readFileSync(join(root, INSTALLED_PLAYWRIGHT), 'utf8')).version;
  } catch (err) {
    return `The CI image was built for Playwright ${image}, but the installed version could not be read from ${INSTALLED_PLAYWRIGHT}: ${(err as Error).message}. Run pnpm install --frozen-lockfile.`;
  }
  if (installed === image) return undefined;
  return `The CI image was built for Playwright ${image}, but ${String(installed)} is installed. ${REBUILD}`;
}

/**
 * Installs the engines the profile's gates use: all three, or Chromium under publish. On Linux in CI,
 * their system libraries too, unless the job runs in the CI image, which has them: then it installs
 * nothing unless the image was built for the Playwright that is installed.
 */
function install(io: PlaywrightIo): number {
  const image = io.env[IMAGE_PLAYWRIGHT];
  const problem = image === undefined ? undefined : imageProblem(io.root, image);
  if (problem) {
    io.write(`install: FAIL. ${problem}\n`);
    return 1;
  }
  const deps =
    process.platform === 'linux' && io.env.CI === 'true' && image === undefined
      ? ['--with-deps']
      : [];
  const engines = pageEngines(io.env.GAUNTLET_PROFILE === PUBLISH_PROFILE);
  return io.run(io.root, PLAYWRIGHT, ['install', ...deps, ...engines], browsersEnv(io.root));
}

/** Runs Playwright for one gate with a JSON report, and reads the report back. */
function runPlaywright(io: PlaywrightIo, gate: string, args: string[]) {
  const json = join(io.root, 'reports', 'playwright', `${gate}.json`);
  rmSync(json, { force: true });
  const env = { ...browsersEnv(io.root), PLAYWRIGHT_JSON_OUTPUT_FILE: json };
  const status = io.run(
    io.root,
    PLAYWRIGHT,
    ['test', ...args, ...parallelArgs(), '--reporter=list,json'],
    env,
  );
  const report: PlaywrightReport | null = existsSync(json)
    ? JSON.parse(readFileSync(json, 'utf8'))
    : null;
  return { status, report };
}

const projectArgs = (prefix: string, engines: readonly string[] = ENGINES) =>
  engines.map((engine) => `--project=${prefix}-${engine}`);

type PlaywrightRun = { status: number; report: PlaywrightReport | null };

/**
 * Judges one or more Playwright runs of a gate together, as if they were one run that covered
 * `engines`.
 */
function judge(
  prefix: string,
  results: PlaywrightRun[],
  expected: Expected | ((engine: string) => Expected),
  engines: readonly string[] = ENGINES,
) {
  const problems = results.flatMap(({ status, report }) =>
    report
      ? reportProblems(prefix, report, testRuns(report), engines)
      : [`Playwright wrote no JSON report (exit code ${status}).`],
  );
  const runs = results.flatMap(({ report }) => (report ? testRuns(report) : []));
  if (results.every((r) => r.report !== null))
    problems.push(...engineProblems(prefix, runs, expected, engines));
  const failed = results.find((r) => r.status !== 0);
  if (failed && problems.length === 0)
    problems.push(`Playwright exited with code ${failed.status}.`);
  return problems;
}

type Outcome = { value: string; problems: string[]; metrics: object; selection?: object };

/**
 * Runs G-BDD's Playwright runs for these engines: every scenario in Chromium, then the scenarios
 * that open a browser in the others. With failFast, each run stops at its first failure, and the
 * other engines don't start once Chromium has failed (ADR-0091).
 */
function runBdd(
  io: PlaywrightIo,
  engines: readonly string[],
  single: Scenario[],
  failFast: boolean,
): PlaywrightRun[] {
  const others = engines.filter((engine) => engine !== ONE_ENGINE);
  const filter = single.length > 0 ? ['--grep-invert', oneEngineGrep(single)] : [];
  const stop = failFast ? ['--max-failures=1'] : [];
  const results: PlaywrightRun[] = [];
  if (engines.includes(ONE_ENGINE))
    results.push(
      runPlaywright(io, `bdd-${ONE_ENGINE}`, [...projectArgs('bdd', [ONE_ENGINE]), ...stop]),
    );
  const stopped = failFast && results.some((r) => r.status !== 0);
  if (others.length > 0 && !stopped)
    results.push(
      runPlaywright(io, 'bdd-other-engines', [...projectArgs('bdd', others), ...filter, ...stop]),
    );
  return results;
}

function bdd(io: PlaywrightIo): Outcome {
  const chosen = readEngines(io.env);
  if (chosen.problem !== null)
    return { value: 'could not run', problems: [chosen.problem], metrics: {} };
  const { engines, selected } = chosen;
  const { scenarios, problems } = scenariosIn(io.root);
  if (scenarios.length === 0) problems.push('features/ holds no scenario.');
  problems.push(...forbiddenTags(scenarios));
  if (io.run(io.root, BDDGEN, [], {}) !== 0) problems.push('bddgen could not generate the tests.');
  const single = scenarios.filter(opensNoBrowser);
  const others = engines.filter((engine) => engine !== ONE_ENGINE);
  const failFast = io.env[STOP_AT_FIRST_FAILURE] === '1';
  const results = runBdd(io, engines, single, failFast);
  const count = (engine: string) => scenarios.length - (engine === ONE_ENGINE ? 0 : single.length);
  problems.push(...judge('bdd', results, (engine) => ({ count: count(engine) }), engines));
  const metrics = {
    scenarios: scenarios.length,
    engines: engines.length,
    chromiumOnly: single.length,
  };
  const early = failFast ? `, stopping at the first failure (G-SELF's patch run)` : '';
  if (selected) {
    const ran = engines.map((engine) => `${count(engine)} scenario(s) in ${engine}`).join('; ');
    const value = `${ran}, the part of G-BDD that ${BDD_ENGINES}=${engines.join(',')} selects${early}`;
    return { value, problems, metrics, selection: { engines } };
  }
  const value = `${scenarios.length} scenario(s) in ${ONE_ENGINE}; ${scenarios.length - single.length} of them in ${listEngines(others)} too, and ${single.length} that open no browser in ${ONE_ENGINE} only${early}`;
  return { value, problems, metrics };
}

function nojs(io: PlaywrightIo): Outcome {
  const routes = pageRoutes(join(io.root, 'dist')).map((route) => route.url);
  const problems = judge('e2e', [runPlaywright(io, 'nojs', [NOJS_SPEC, ...projectArgs('e2e')])], {
    titles: routes,
  });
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
  let outcome: Outcome;
  try {
    outcome = GATES[command](io);
  } catch (err) {
    outcome = {
      value: 'could not run',
      problems: [err instanceof Error ? err.message : String(err)],
      metrics: {},
    };
  }
  return report(command, outcome, io);
}

/** Prints a gate's verdict, writes its result, and returns its exit code: 0 pass, 1 fail. */
function report(command: string, outcome: Outcome, io: PlaywrightIo): number {
  const { value, problems, metrics, selection } = outcome;
  const lines = [`\n${command}: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  io.write(`${[...lines, ...problems.map((p) => `  - ${p}`)].join('\n')}\n`);
  if (io.resultFile)
    writeFileSync(
      io.resultFile,
      JSON.stringify({ value, metrics, problems, ...(selection ? { selection } : {}) }, null, 2),
    );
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
