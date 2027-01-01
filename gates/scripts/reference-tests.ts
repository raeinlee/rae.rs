// G-KAT's second step: the Python reference verifier's tests. Owner-controlled (whitepaper §2.4,
// §6.1, R-CRY-18; ADR-0151).
//
//   node gates/scripts/reference-tests.ts   run from the repo root; adds to $GATE_RESULT
//
// Runs pytest twice, in the environment the "python" shared step installed: the verifier's own
// tests (tools/reference-verifier/), and the checks that both implementations judge the same cases
// alike and give the same fixtures (tests/cross-check/). It fails when a test fails, when one is
// skipped, when none ran, and when pytest can't start or leaves no report.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addToResult } from './labels.ts';
import { pythonIn, VERIFIER } from './python-env.ts';

const CROSS_CHECK = 'tests/cross-check';
const REPORTS = 'reports/reference-verifier';

/** Each suite: its name, the folder it runs in, and what its README or docstring adds. */
const SUITES = [
  { name: VERIFIER, folder: VERIFIER, args: [] },
  { name: CROSS_CHECK, folder: '.', args: ['-p', 'no:cacheprovider', CROSS_CHECK] },
];

export interface ReferenceTestsIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  /** Runs the environment's Python in a folder. A null status means that it could not start. */
  run: (cwd: string, args: string[]) => number | null;
}

/** The tests pytest's JUnit report counts, or null when there is no report to read. */
function readCounts(file: string): { tests: number; skipped: number } | null {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const suite = /<testsuite [^>]*>/.exec(text)?.[0];
  if (suite === undefined) return null;
  const count = (name: string) => Number(new RegExp(` ${name}="(\\d+)"`).exec(suite)?.[1]);
  return { tests: count('tests'), skipped: count('skipped') };
}

/** What is wrong with one run, or null. */
function problemOf(status: number | null, counts: ReturnType<typeof readCounts>): string | null {
  if (status === null) return 'pytest could not start';
  if (status !== 0) return `pytest ended with exit code ${status}`;
  if (counts === null) return 'pytest wrote no report';
  if (counts.skipped !== 0) return `${counts.skipped} of ${counts.tests} tests did not run`;
  return counts.tests > 0 ? null : 'no test ran';
}

/** Runs both suites. Returns the exit code: 0 pass, 1 fail. */
export function referenceTests(io: ReferenceTestsIo): number {
  const reports = join(io.root, REPORTS);
  rmSync(reports, { recursive: true, force: true });
  mkdirSync(reports, { recursive: true });
  const problems: string[] = [];
  let tests = 0;
  for (const [i, { name, folder, args }] of SUITES.entries()) {
    const report = join(reports, `${i}.xml`);
    const pytest = ['-I', '-B', '-m', 'pytest', '-q', `--junitxml=${report}`, ...args];
    const status = io.run(join(io.root, folder), pytest);
    const counts = readCounts(report);
    const problem = problemOf(status, counts);
    if (problem !== null) problems.push(`${name}: ${problem}.`);
    tests += counts?.tests ?? 0;
  }
  const value = `${tests} reference verifier tests`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(
    `\nreference-tests: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`,
  );
  addToResult(io.resultFile, value, problems, {});
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the step and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = process.cwd();
  process.exitCode = referenceTests({
    root,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: (cwd, args) => spawnSync(pythonIn(root), args, { cwd, stdio: 'inherit' }).status,
  });
}
