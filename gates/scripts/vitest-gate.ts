// Gates built on Vitest tests: G-UNIT, G-KAT, and G-GOLD from S0.3b. Owner-controlled
// (whitepaper §2.4, §6.1; ADR-0006).
//
//   node gates/scripts/vitest-gate.ts <project>            run from the repo root; writes $GATE_RESULT
//   node gates/scripts/vitest-gate.ts <project> --shared   judges the gauntlet's shared run instead
//
// Runs one project of gates/vitest.config.ts, a whole set of test directories, and fails unless:
// - at least one test ran, and every test file loaded and every test passed;
// - no test was skipped or left as a todo;
// - every fast-check property ran at least unit.propertyRuns cases (gates/thresholds.json), none
//   failed or was interrupted, and every test under tests/property/ ran at least one property;
// - no test file changes fast-check's global settings or turns off its plugins.
// The gate never writes snapshots (`--update=none`) and never honors `.only`.
//
// With --shared (G-UNIT in the gauntlet; ADR-0014) it runs nothing. It judges its project's part
// of the run the gauntlet's "vitest" shared step made (gates/scripts/vitest-shared.ts), by the
// same rules: that project's own report and property runs, and the errors Vitest caught outside
// the tests that came from its files or from no file. The run must be from this gauntlet run.

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import type { SharedError } from '../vitest/project-reporter.ts';
import type { PropertyRun } from '../vitest/property-setup.ts';
import { limit, readThresholds } from './thresholds.ts';

export const VITEST_CONFIG = 'gates/vitest.config.ts';
/** Where the gauntlet's shared Vitest run leaves its reports (gates/scripts/vitest-shared.ts). */
export const SHARED_DIR = 'reports/vitest/shared';
export const PROPERTY_DIR = 'tests/property/';

/** The parts of Vitest's JSON report the gate reads. */
export interface VitestReport {
  success: boolean;
  numTotalTests: number;
  testResults: {
    name: string;
    status: string;
    message: string;
    assertionResults: { ancestorTitles: string[]; title: string; status: string }[];
  }[];
}

export interface VitestGateResult {
  tests: number;
  passed: number;
  properties: PropertyRun[];
  fewestRuns: number | null;
  problems: string[];
}

/** fast-check settings a test file may not touch: they would hide a property from G-UNIT. */
const FORBIDDEN = new Set([
  'configureGlobal',
  'resetConfigureGlobal',
  'installGlobalPlugin',
  'noGlobalPlugins',
  'noDefaultPlugins',
]);

/** Where a test file names a forbidden fast-check setting, as code (strings and comments don't count). */
export function forbiddenSettingsIn(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && FORBIDDEN.has(node.text)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      found.push(
        `${file}:${line + 1}: sets fast-check's "${node.text}". Tests never change how properties run (ADR-0006).`,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

type TestFile = VitestReport['testResults'][number];
type TestCase = TestFile['assertionResults'][number];

const testName = (test: TestCase) => [...test.ancestorTitles, test.title].join(' > ');
const pathOf = (root: string, file: TestFile) => relative(root, file.name).split('\\').join('/');

function testCaseProblem(at: string, test: TestCase): string[] {
  if (test.status === 'passed') return [];
  if (test.status === 'failed') return [`${at}: "${testName(test)}" failed.`];
  return [`${at}: "${testName(test)}" did not run (${test.status}). Tests must run.`];
}

function testFileProblems(root: string, file: TestFile): string[] {
  const at = pathOf(root, file);
  const loadError =
    file.status !== 'passed' && file.assertionResults.length === 0
      ? [`${at} failed to run: ${file.message.split('\n')[0]}`]
      : [];
  return [...loadError, ...file.assertionResults.flatMap((test) => testCaseProblem(at, test))];
}

function testProblems(report: VitestReport, root: string): string[] {
  const problems = report.testResults.flatMap((file) => testFileProblems(root, file));
  if (report.numTotalTests === 0) problems.unshift('No tests ran.');
  if (!report.success && problems.length === 0) problems.push('Vitest reported a failure.');
  return problems;
}

function runProblem(run: PropertyRun, minimum: number): string[] {
  const at = `${run.file}: "${run.test}"`;
  if (run.failed) return [`${at}: a property failed.`];
  if (run.interrupted) return [`${at}: a property was interrupted.`];
  if (run.numRuns >= minimum) return [];
  return [`${at}: a property ran ${run.numRuns} cases; unit.propertyRuns needs ${minimum}.`];
}

/** Passing tests under tests/property/ that ran no property. */
function propertylessTests(report: VitestReport, root: string, runs: PropertyRun[]): string[] {
  const recorded = new Set(runs.map((run) => `${run.file}\0${run.test}`));
  return report.testResults
    .map((file) => ({ at: pathOf(root, file), file }))
    .filter(({ at }) => at.startsWith(PROPERTY_DIR))
    .flatMap(({ at, file }) =>
      file.assertionResults
        .filter((test) => test.status === 'passed' && !recorded.has(`${at}\0${testName(test)}`))
        .map((test) => `${at}: "${testName(test)}" is in ${PROPERTY_DIR} but ran no property.`),
    );
}

/** Judges one Vitest run: its JSON report, the recorded properties and the test files' text. */
export function evaluate(
  root: string,
  report: VitestReport,
  runs: PropertyRun[],
  minimumRuns: number,
  readTestFile: (path: string) => string,
): VitestGateResult {
  const settings = report.testResults.flatMap((file) =>
    forbiddenSettingsIn(pathOf(root, file), readTestFile(file.name)),
  );
  const tests = report.testResults.flatMap((file) => file.assertionResults);
  return {
    tests: tests.length,
    passed: tests.filter((test) => test.status === 'passed').length,
    properties: runs,
    fewestRuns: runs.length === 0 ? null : Math.min(...runs.map((run) => run.numRuns)),
    problems: [
      ...testProblems(report, root),
      ...runs.flatMap((run) => runProblem(run, minimumRuns)),
      ...propertylessTests(report, root, runs),
      ...settings,
    ],
  };
}

/** Reads every JSON line the setup file wrote to a PROPERTY_RUNS_DIR. */
export function readPropertyRuns(dir: string): PropertyRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .flatMap((name) => readFileSync(join(dir, name), 'utf8').split('\n'))
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as PropertyRun);
}

/** How a gate runs Vitest: from the repo root, with extra arguments and environment. */
export type VitestRunner = (root: string, args: string[], env: NodeJS.ProcessEnv) => number;

/** Runs Vitest from the repo's node_modules with the gates' config. Returns its exit code. */
export const runVitest: VitestRunner = (root, args, env) => {
  const cli = join(root, 'node_modules', 'vitest', 'vitest.mjs');
  const fixed = ['run', '--config', VITEST_CONFIG, '--update=none', '--allowOnly=false'];
  const out = spawnSync(process.execPath, [cli, ...fixed, ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  // A null status means Vitest was killed by a signal.
  return out.status ?? 1;
};

/** What a gate script needs from its process. The script's entry point passes the real ones. */
export interface GateIo {
  root: string;
  /** Where the runner wants the gate's result ($GATE_RESULT), if anywhere. */
  resultFile: string | undefined;
  write: (text: string) => void;
  run: VitestRunner;
  /** $GAUNTLET_RUN, which a gate judging the shared run checks the run against. */
  runId?: string | undefined;
}

/** How a gate gets its Vitest run: its own, or the gauntlet's shared run (ADR-0014). */
export interface GateOptions {
  shared?: boolean;
}

/** A one-line summary for the gate report. */
export function gateValue(result: VitestGateResult): string {
  const tests = `${result.passed}/${result.tests} tests passed`;
  if (result.fewestRuns === null) return tests;
  const n = result.properties.length;
  return `${tests}; ${n} ${n === 1 ? 'property' : 'properties'}, fewest cases ${result.fewestRuns}`;
}

const NO_REPORT = (problem: string): VitestGateResult => ({
  tests: 0,
  passed: 0,
  properties: [],
  fewestRuns: null,
  problems: [problem],
});

/** Runs one project and judges it. Returns the exit code: 0 pass, 1 fail, 2 bad arguments. */
export function vitestGate(
  project: string | undefined,
  io: GateIo,
  options: GateOptions = {},
): number {
  if (!project || !/^[a-z][a-z0-9-]*$/.test(project)) {
    io.write('usage: node gates/scripts/vitest-gate.ts <project> [--shared]\n');
    return 2;
  }
  if (options.shared) return finish(project, judgeShared(project, io), io);
  const json = join(io.root, 'reports', 'vitest', `${project}.json`);
  const runsDir = join(io.root, 'reports', 'vitest', `${project}-property-runs`);
  rmSync(json, { force: true });
  rmSync(runsDir, { recursive: true, force: true });
  const reporters = ['--reporter=default', '--reporter=json', `--outputFile.json=${json}`];
  const exitCode = io.run(io.root, ['--project', project, ...reporters], {
    PROPERTY_RUNS_DIR: runsDir,
  });
  const minimum = limit(readThresholds(io.root), 'unit.propertyRuns').value;
  const result = existsSync(json)
    ? evaluate(
        io.root,
        JSON.parse(readFileSync(json, 'utf8')),
        readPropertyRuns(runsDir),
        minimum,
        (path) => readFileSync(path, 'utf8'),
      )
    : NO_REPORT('Vitest wrote no report.');
  if (exitCode !== 0 && result.problems.length === 0) {
    result.problems.push(`Vitest exited with code ${exitCode} (project "${project}").`);
  }
  return finish(project, result, io);
}

/** Vitest's exit code in this gauntlet run's shared run, or why there is none to judge. */
export function readSharedRun(
  root: string,
  runId: string | undefined,
): { exitCode: number } | { problem: string } {
  if (!runId) {
    return { problem: '--shared works only inside the gauntlet ($GAUNTLET_RUN is not set).' };
  }
  const missing = {
    problem: `There is no shared Vitest run from this gauntlet run in ${SHARED_DIR}/run.json.`,
  };
  const file = join(root, SHARED_DIR, 'run.json');
  if (!existsSync(file)) return missing;
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as { run?: unknown; exitCode?: unknown };
    if (data.run !== runId || !Number.isInteger(data.exitCode)) return missing;
    return { exitCode: data.exitCode as number };
  } catch {
    return missing;
  }
}

/**
 * The errors of the shared run that belong to a project: those from its own test files, and
 * those Vitest could not tie to any file (a run of the project alone would have had them too).
 */
export function sharedErrorsFor(root: string, projectFiles: Set<string>): string[] {
  const file = join(root, SHARED_DIR, 'errors.json');
  if (!existsSync(file)) return [];
  const errors = JSON.parse(readFileSync(file, 'utf8')) as SharedError[];
  const first = (message: string) => message.split('\n')[0];
  return errors.flatMap((e) => {
    if (e.file === null) {
      return [`Vitest reported an error outside any test file: ${first(e.message)}`];
    }
    if (!projectFiles.has(e.file)) return [];
    const at = relative(root, e.file).split('\\').join('/');
    return [`${at}: Vitest reported an error outside any test: ${first(e.message)}`];
  });
}

/** Judges a project's part of the gauntlet's shared run, by the rules of a run of its own. */
function judgeShared(project: string, io: GateIo): VitestGateResult {
  const run = readSharedRun(io.root, io.runId);
  if ('problem' in run) return NO_REPORT(run.problem);
  const json = join(io.root, SHARED_DIR, `${project}.json`);
  if (!existsSync(json)) return NO_REPORT('Vitest wrote no report.');
  const report = JSON.parse(readFileSync(json, 'utf8')) as VitestReport;
  const files = new Set(report.testResults.map((file) => file.name));
  const mine = new Set([...files].map((file) => relative(io.root, file).split('\\').join('/')));
  const runs = readPropertyRuns(join(io.root, SHARED_DIR, 'property-runs')).filter((r) =>
    mine.has(r.file),
  );
  const minimum = limit(readThresholds(io.root), 'unit.propertyRuns').value;
  const result = evaluate(io.root, report, runs, minimum, (path) => readFileSync(path, 'utf8'));
  result.problems.push(...sharedErrorsFor(io.root, files));
  return result;
}

function finish(project: string, result: VitestGateResult, io: GateIo): number {
  const value = gateValue(result);
  const passed = result.problems.length === 0;
  const lines = [`\nvitest-gate (${project}): ${passed ? 'PASS' : 'FAIL'}. ${value}.`];
  for (const problem of result.problems) lines.push(`  - ${problem}`);
  io.write(`${lines.join('\n')}\n`);
  if (io.resultFile) {
    const { tests, properties, fewestRuns, problems } = result;
    const metrics = { tests, passed: result.passed, properties: properties.length, fewestRuns };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, properties, problems }, null, 2));
  }
  return passed ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const [project, ...rest] = process.argv.slice(2);
  const shared = rest.length === 1 && rest[0] === '--shared';
  process.exitCode =
    rest.length > 0 && !shared
      ? vitestGate(undefined, {
          root: '',
          resultFile: undefined,
          write: (t) => process.stdout.write(t),
          run: runVitest,
        })
      : vitestGate(
          project,
          {
            root: process.cwd(),
            resultFile: process.env.GATE_RESULT,
            write: (text) => process.stdout.write(text),
            run: runVitest,
            runId: process.env.GAUNTLET_RUN,
          },
          { shared },
        );
}
