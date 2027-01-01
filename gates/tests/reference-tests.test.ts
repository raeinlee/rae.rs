import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pythonIn, VERIFIER } from '../scripts/python-env.ts';
import { referenceTests } from '../scripts/reference-tests.ts';

const ROOT = join(import.meta.dirname, '..', '..');

/** pytest's JUnit report for one run. */
const junit = (counts: {
  tests?: number;
  skipped?: number;
  failures?: number;
  errors?: number;
}) => {
  const { tests = 5, skipped = 0, failures = 0, errors = 0 } = counts;
  return `<?xml version="1.0"?><testsuites name="pytest tests"><testsuite name="pytest" errors="${errors}" failures="${failures}" skipped="${skipped}" tests="${tests}" time="1"></testsuite></testsuites>`;
};

type Answer = { status: number | null; report: string | undefined };
const PASSES: Answer = { status: 0, report: junit({}) };

/** Runs the step with a fake pytest that gives each suite, in turn, one of the answers. */
function run(answers: Answer[] = [PASSES, PASSES], earlier?: object) {
  const root = mkdtempSync(join(tmpdir(), 'reference-tests-'));
  const resultFile = join(root, 'result.json');
  if (earlier) writeFileSync(resultFile, JSON.stringify(earlier));
  const calls: { cwd: string; args: string[] }[] = [];
  const out: string[] = [];
  const code = referenceTests({
    root,
    resultFile,
    write: (t) => out.push(t),
    run: (cwd, args) => {
      const { status, report } = answers[calls.length] ?? PASSES;
      const file = args.find((a) => a.startsWith('--junitxml='))?.slice('--junitxml='.length);
      if (report !== undefined) writeFileSync(String(file), report);
      calls.push({ cwd, args: args.filter((a) => !a.startsWith('--junitxml=')) });
      return status;
    },
  });
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  return { root, code, calls, out: out.join(''), result };
}

describe('referenceTests', () => {
  it("runs the verifier's own tests and the cross-checks, and adds to the gate's result", () => {
    const metrics = { tests: 900 };
    const { root, code, calls, out, result } = run(undefined, { value: '900/900', metrics });
    expect(code).toBe(0);
    expect(calls).toEqual([
      { cwd: join(root, VERIFIER), args: ['-I', '-B', '-m', 'pytest', '-q'] },
      {
        cwd: root,
        args: ['-I', '-B', '-m', 'pytest', '-q', '-p', 'no:cacheprovider', 'tests/cross-check'],
      },
    ]);
    expect(out).toContain('reference-tests: PASS. 10 reference verifier tests.');
    expect(result).toMatchObject({
      value: '900/900; 10 reference verifier tests',
      metrics,
      problems: [],
    });
  });

  it.each<[string, Answer, string]>([
    [
      'a test failed',
      { status: 1, report: junit({ failures: 1 }) },
      'pytest ended with exit code 1',
    ],
    ['pytest could not start', { status: null, report: undefined }, 'pytest could not start'],
    ['pytest wrote no report', { status: 0, report: undefined }, 'pytest wrote no report'],
    [
      'a test was skipped',
      { status: 0, report: junit({ skipped: 2 }) },
      '2 of 5 tests did not run',
    ],
    ['no test ran', { status: 0, report: junit({ tests: 0 }) }, 'no test ran'],
    ['the report is not readable', { status: 0, report: '<x/>' }, 'pytest wrote no report'],
  ])('fails when %s, in either suite', (_, answer, why) => {
    const own = run([answer, PASSES]);
    expect(own.code).toBe(1);
    expect(own.result.problems).toEqual([`${VERIFIER}: ${why}.`]);
    const cross = run([PASSES, answer]);
    expect(cross.code).toBe(1);
    expect(cross.result.problems).toEqual([`tests/cross-check: ${why}.`]);
  });
});

describe('reference-tests.ts on the command line', () => {
  it('runs pytest in the installed environment, and fails without one', () => {
    const root = mkdtempSync(join(tmpdir(), 'reference-tests-'));
    mkdirSync(join(root, VERIFIER), { recursive: true });
    for (const name of ['requirements.txt', 'requirements-dev.txt'])
      writeFileSync(join(root, VERIFIER, name), 'TEST==1\n');
    const cli = (resultFile: string) =>
      spawnSync(process.execPath, [join(ROOT, 'gates/scripts/reference-tests.ts')], {
        cwd: root,
        env: { ...process.env, GATE_RESULT: resultFile },
        encoding: 'utf8',
      });
    const resultFile = join(root, 'result.json');
    const without = cli(resultFile);
    expect(without.status).toBe(1);
    expect(readFileSync(resultFile, 'utf8')).toContain('pytest could not start');
    const python = pythonIn(root);
    mkdirSync(dirname(python), { recursive: true });
    const script = [
      '#!/bin/sh',
      'for a in "$@"; do case "$a" in',
      `  --junitxml=*) echo '${junit({})}' > "\${a#--junitxml=}" ;;`,
      'esac; done',
      '',
    ].join('\n');
    writeFileSync(python, script);
    chmodSync(python, 0o755);
    const out = cli('');
    expect(out.status, out.stdout).toBe(0);
    expect(out.stdout).toContain('reference-tests: PASS.');
  });
});
