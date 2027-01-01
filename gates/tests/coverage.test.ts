import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type CoverageSummary,
  coverageGate,
  coverageMetrics,
  evaluateCoverage,
  gateValue,
  SUMMARY_FILE,
} from '../scripts/coverage.ts';
import {
  COVERAGE_EXCLUDE,
  COVERAGE_INCLUDE,
  inCoverageScope,
  LIB_PREFIX,
} from '../scripts/coverage-scope.ts';
import { parseThresholds } from '../scripts/thresholds.ts';
import { SHARED_DIR } from '../scripts/vitest-shared.ts';
import { gitRepo } from './git-repo.ts';
import { ROOT, vitestProject } from './vitest-project.ts';

const SCRIPT = join(ROOT, 'gates', 'scripts', 'coverage.ts');
const THRESHOLDS = readFileSync(join(ROOT, 'gates', 'thresholds.json'), 'utf8');
const R = '/repo';

/** A copy of the real thresholds, with some limit values changed. */
function thresholdsWith(values: Record<string, number> = {}) {
  const data = JSON.parse(THRESHOLDS);
  for (const [id, value] of Object.entries(values)) data.limits[id].value = value;
  return parseThresholds(JSON.stringify(data));
}

/** Counts as [covered, total] for lines, branches and functions. */
type Triple = [[number, number], [number, number], [number, number]];

function summary(files: Record<string, Triple>): CoverageSummary {
  const counts = ([covered, total]: [number, number]) => ({ covered, total });
  const entries = Object.entries(files).map(([file, [l, b, f]]) => [
    `${R}/${file}`,
    { lines: counts(l), branches: counts(b), functions: counts(f) },
  ]);
  const total = { lines: counts([0, 0]), branches: counts([0, 0]), functions: counts([0, 0]) };
  return { total, ...Object.fromEntries(entries) };
}

const FULL: Triple = [
  [100, 100],
  [50, 50],
  [10, 10],
];

describe('inCoverageScope', () => {
  it.each([
    'src/lib/crypto/hash.ts',
    'src/lib/a.js',
    'src/islands/hero.ts',
    'src/lib/a.tsx',
    'src/lib/a.mts',
    'src/lib/a.cjs',
    'scripts/chain/mint.ts',
    'gates/scripts/coverage.ts',
    'src/lib/a.test.ts',
    'signer/src/history.ts',
    'signer/vpw-sign.mjs',
    'ops/ledger-repo/check.ts',
    'ops/ledger-repo/scripts/deep/append.cjs',
  ])('includes %s', (file) => {
    expect(inCoverageScope(file)).toBe(true);
  });

  it.each([
    'src/generated/merkle.ts',
    'src/env.d.ts',
    'src/lib/types.d.mts',
    'src/pages/index.astro',
    'src/lib/data.json',
    'src/lib/Makefile',
    'src/lib.d/x',
    'gates/run.mjs',
    'gates/tests/coverage.test.ts',
    'gates/vitest.config.ts',
    'tests/unit/a.test.ts',
    'vitest.config.ts',
    'srcx/a.ts',
    'scripts.ts',
    'signer/tests/history.test.ts',
    'signer/tests/helpers.ts',
    'signer/src/history.test.ts',
    'signer/src/env.d.ts',
    'signer/package.json',
    'ops/ledger-repo/tests/append.test.mts',
    'ops/accounts.ts',
  ])('excludes %s', (file) => {
    expect(inCoverageScope(file)).toBe(false);
  });

  it.each([
    'src/lib/crypto/hash.ts',
    'src/a.jsx',
    'scripts/a.mjs',
    'gates/scripts/a.cts',
    'src/generated/a.ts',
    'src/env.d.ts',
    'src/pages/index.astro',
    'gates/run.mjs',
    'tests/unit/a.test.ts',
    'signer/vpw-sign.ts',
    'signer/src/history.ts',
    'signer/src/history.test.ts',
    'signer/tests/deep/helpers.ts',
    'ops/ledger-repo/check.mjs',
    'ops/ledger-repo/src/check.test.cts',
    'ops/ledger-repo/tests/check.test.ts',
    'ops/other/check.ts',
  ])('agrees with the globs Vitest uses for %s', (file) => {
    const included = COVERAGE_INCLUDE.some((glob) => matchesGlob(file, glob));
    const excluded = COVERAGE_EXCLUDE.some((glob) => matchesGlob(file, glob));
    expect(included && !excluded).toBe(inCoverageScope(file));
  });

  it('marks the library as src/lib/', () => {
    expect(LIB_PREFIX).toBe('src/lib/');
  });
});

describe('evaluateCoverage', () => {
  const scope = ['src/lib/a.ts', 'gates/scripts/g.ts'];

  it('passes when the library and the repo meet their limits', () => {
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': FULL, 'gates/scripts/g.ts': FULL }),
      scope,
      thresholdsWith(),
    );
    expect(result).toEqual({
      lib: { files: 1, lines: 100, branches: 100, functions: 100 },
      repo: { files: 2, lines: 100, branches: 100, functions: 100 },
      weakest: [],
      problems: [],
    });
  });

  it('fails when the library is below 98% on any metric, and names the file', () => {
    const lib: Triple = [
      [100, 100],
      [97, 100],
      [10, 10],
    ];
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': lib, 'gates/scripts/g.ts': FULL }),
      scope,
      thresholdsWith(),
    );
    expect(result.problems).toEqual(['src/lib/**: branches 97% is below 98%.']);
    expect(result.weakest).toEqual([
      { file: 'src/lib/a.ts', percentages: { lines: 100, branches: 97, functions: 100 } },
    ]);
  });

  it('fails when the whole repo is below 90%, counting every file in scope', () => {
    const weak: Triple = [
      [10, 100],
      [0, 50],
      [0, 10],
    ];
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': FULL, 'gates/scripts/g.ts': weak }),
      scope,
      thresholdsWith(),
    );
    expect(result.repo).toEqual({ files: 2, lines: 55, branches: 50, functions: 50 });
    expect(result.problems).toEqual([
      'the whole repo: lines 55% is below 90%.',
      'the whole repo: branches 50% is below 90%.',
      'the whole repo: functions 50% is below 90%.',
    ]);
  });

  it('compares unrounded values, so 97.999% does not pass 98%', () => {
    const lib: Triple = [
      [97_999, 100_000],
      [1, 1],
      [1, 1],
    ];
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': lib }),
      ['src/lib/a.ts'],
      thresholdsWith(),
    );
    expect(result.problems).toContain('src/lib/**: lines 97.99% is below 98%.');
  });

  it('fails on a file in scope with no coverage data, and counts nothing for it', () => {
    const result = evaluateCoverage(R, summary({ 'src/lib/a.ts': FULL }), scope, thresholdsWith());
    expect(result.problems).toEqual([
      "gates/scripts/g.ts is in G-COV's scope but has no coverage data.",
    ]);
  });

  // A folder of its own can't hide behind the size of the repo (ADR-0151).
  it.each(['signer', 'ops/ledger-repo'])(
    'holds %s/ to the whole-repo limits on its own, and names its weak files',
    (folder) => {
      const half: Triple = [
        [10, 10],
        [1, 2],
        [1, 1],
      ];
      const files = { 'src/lib/a.ts': FULL, [`${folder}/a.ts`]: FULL, [`${folder}/b.ts`]: half };
      const judge = (limits = {}) =>
        evaluateCoverage(R, summary(files), Object.keys(files), thresholdsWith(limits));
      // 51 of 52 branches pass 90%; with the limit raised, only the folder fails.
      expect(judge().problems).toEqual([]);
      const raised = judge({ 'coverage.repo.branches': 98.5 });
      expect(raised.problems).toEqual([`${folder}/: branches 98.07% is below 98.5%.`]);
      const alone = { 'src/lib/a.ts': FULL, [`${folder}/b.ts`]: half };
      const { problems, weakest } = evaluateCoverage(
        R,
        summary(alone),
        Object.keys(alone),
        thresholdsWith(),
      );
      expect(problems).toEqual([`${folder}/: branches 50% is below 90%.`]);
      expect(weakest.map(({ file }) => file)).toEqual([`${folder}/b.ts`]);
    },
  );

  it('ignores files outside the scope and the summary total', () => {
    const weak: Triple = [
      [0, 100],
      [0, 100],
      [0, 100],
    ];
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': FULL, 'gates/scripts/g.ts': FULL, 'elsewhere/x.ts': weak }),
      scope,
      thresholdsWith(),
    );
    expect(result.problems).toEqual([]);
  });

  it('counts a metric with nothing to measure as 100%', () => {
    const empty: Triple = [
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    const result = evaluateCoverage(
      R,
      summary({ 'src/lib/a.ts': empty }),
      ['src/lib/a.ts'],
      thresholdsWith(),
    );
    expect(result.lib).toEqual({ files: 1, lines: 100, branches: 100, functions: 100 });
  });

  it('reads its limits from thresholds.json', () => {
    const lib: Triple = [
      [99, 100],
      [99, 100],
      [99, 100],
    ];
    const files = summary({ 'src/lib/a.ts': lib });
    const one = ['src/lib/a.ts'];
    expect(evaluateCoverage(R, files, one, thresholdsWith()).problems).toEqual([]);
    const raised = thresholdsWith({ 'coverage.lib.functions': 99.5, 'coverage.repo.lines': 99.5 });
    expect(evaluateCoverage(R, files, one, raised).problems).toEqual([
      'src/lib/**: functions 99% is below 99.5%.',
      'the whole repo: lines 99% is below 99.5%.',
    ]);
  });
});

describe('the gate report', () => {
  const result = {
    lib: { files: 4, lines: 100, branches: 98.765, functions: 100 },
    repo: { files: 9, lines: 95.5, branches: 90.019, functions: 97 },
    weakest: [],
    problems: [],
  };

  it('shows both areas, rounded down to two decimals', () => {
    expect(gateValue(result)).toBe(
      'src/lib 100% lines, 98.76% branches, 100% functions; repo 95.5% lines, 90.01% branches, 97% functions',
    );
  });

  it('rounds without floating-point error: 23 of 125 is 18.4, not 18.39', () => {
    const lib = { files: 1, lines: (100 * 23) / 125, branches: 100, functions: 100 };
    expect(coverageMetrics({ ...result, lib })['coverage.lib.lines']).toBe(18.4);
  });

  it('names each measured score like its limit, for the ratchet', () => {
    expect(coverageMetrics(result)).toEqual({
      'coverage.lib.lines': 100,
      'coverage.lib.branches': 98.76,
      'coverage.lib.functions': 100,
      'coverage.repo.lines': 95.5,
      'coverage.repo.branches': 90.01,
      'coverage.repo.functions': 97,
    });
  });
});

describe('coverage.ts as the G-COV gate', { timeout: 120_000 }, () => {
  const gate = (root: string) => {
    const resultFile = join(root, 'result.json');
    const out = spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });
    return {
      status: out.status,
      stdout: out.stdout,
      result: JSON.parse(readFileSync(resultFile, 'utf8')),
    };
  };

  // The project holds copies of two gate scripts, which count toward the whole repo. Only
  // src/lib/ is under test here, so the project's repo-wide limits are 0.
  const project = (files: Record<string, string>) =>
    vitestProject(files, {
      'coverage.repo.lines': 0,
      'coverage.repo.branches': 0,
      'coverage.repo.functions': 0,
    });

  const lib = 'export const sign = (n: number) => (n < 0 ? -1 : 1);\n';
  const test = (values: number[]) =>
    [
      "import { expect, it } from 'vitest';",
      "import { sign } from '../../src/lib/sign.ts';",
      `it('signs', () => { for (const n of ${JSON.stringify(values)}) expect(Math.abs(sign(n))).toBe(1); });`,
      '',
    ].join('\n');

  it('passes when every branch in src/lib/ runs, and records the scores', () => {
    const root = project({
      'src/lib/sign.ts': lib,
      'tests/unit/sign.test.ts': test([-1, 1]),
    });
    const { status, stdout, result } = gate(root);
    expect(status, stdout).toBe(0);
    expect(result.metrics).toMatchObject({
      'coverage.lib.lines': 100,
      'coverage.lib.branches': 100,
      'coverage.lib.functions': 100,
    });
    expect(Object.keys(result.metrics)).toHaveLength(6);
    expect(result.problems).toEqual([]);
  });

  it('fails on an untested branch in src/lib/', () => {
    const root = project({ 'src/lib/sign.ts': lib, 'tests/unit/sign.test.ts': test([1]) });
    const { status, stdout, result } = gate(root);
    expect(status, stdout).toBe(1);
    expect(result.problems).toContain('src/lib/**: branches 50% is below 98%.');
  });

  it('runs the tests of signer/ and ops/ledger-repo/, and fails on a branch they leave out', () => {
    const own = (folder: string, values: number[]) => ({
      [`${folder}/src/sign.ts`]: lib,
      [`${folder}/tests/sign.test.ts`]: test(values).replace('../../src/lib/', '../src/'),
      [`${folder}/tests/helpers.ts`]: 'export const unused = () => 1;\n',
    });
    const project = (values: number[]) =>
      vitestProject({
        'src/lib/sign.ts': lib,
        'tests/unit/sign.test.ts': test([-1, 1]),
        ...own('signer', [-1, 1]),
        ...own('ops/ledger-repo', values),
      });
    const { result } = gate(project([1]));
    expect(result.problems).toContain('ops/ledger-repo/: branches 50% is below 90%.');
    expect(result.problems.join('\n')).not.toContain('signer/');
    expect(gate(project([-1, 1])).result.problems.join('\n')).not.toMatch(/signer|ledger-repo/);
  });

  it('fails on a file in scope that no test loads', () => {
    const root = project({
      'src/lib/sign.ts': lib,
      'src/lib/unused.ts': 'export const unused = 1;\n',
      'tests/unit/sign.test.ts': test([-1, 1]),
    });
    const { status, stdout, result } = gate(root);
    expect(status, stdout).toBe(1);
    expect(result.problems.join('\n')).toMatch(/src\/lib\/\*\*: (lines|functions)/);
  });
});

describe('coverageGate, in process', () => {
  /** A git repo with one library file, and a fake Vitest that writes `counts` as its summary. */
  function setup(counts: Triple | null, exitCode = 0, resultFile: 'result' | 'none' = 'result') {
    const root = gitRepo({ 'gates/thresholds.json': THRESHOLDS, 'src/lib/a.ts': 'export {};\n' });
    const calls: string[][] = [];
    let output = '';
    const io = {
      root,
      resultFile: resultFile === 'result' ? join(root, 'result.json') : undefined,
      write: (text: string) => {
        output += text;
      },
      run: (_root: string, args: string[]) => {
        calls.push(args);
        if (counts) {
          const file = join(root, SUMMARY_FILE);
          mkdirSync(dirname(file), { recursive: true });
          const data = summary({ 'src/lib/a.ts': counts });
          const absolute = Object.fromEntries(
            Object.entries(data).map(([k, v]) => [
              k === 'total' ? k : join(root, k.slice(R.length + 1)),
              v,
            ]),
          );
          writeFileSync(file, JSON.stringify(absolute));
        }
        return exitCode;
      },
    };
    return { root, io, calls, output: () => output };
  }

  it('runs every project with coverage, then passes and writes the scores', () => {
    const s = setup(FULL);
    expect(coverageGate(s.io)).toBe(0);
    expect(s.calls).toEqual([['--coverage.enabled', '--reporter=dot']]);
    expect(s.output()).toContain('coverage: PASS. src/lib 100% lines');
    const result = JSON.parse(readFileSync(join(s.root, 'result.json'), 'utf8'));
    expect(result).toMatchObject({
      value: gateValue(result),
      metrics: { 'coverage.lib.lines': 100, 'coverage.repo.functions': 100 },
      lib: { files: 1 },
      repo: { files: 1 },
      problems: [],
    });
  });

  it('fails and lists the problems and the weakest library files', () => {
    const s = setup([
      [1, 2],
      [1, 2],
      [1, 2],
    ]);
    expect(coverageGate(s.io)).toBe(1);
    expect(s.output()).toContain('coverage: FAIL.');
    expect(s.output()).toContain('  - src/lib/**: lines 50% is below 98%.');
    expect(s.output()).toContain('    src/lib/a.ts: 50% lines, 50% branches, 50% functions');
  });

  it('says when tests failed, and still judges the coverage', () => {
    const s = setup(FULL, 1);
    expect(coverageGate(s.io)).toBe(0);
    expect(s.output()).toContain('(Some tests failed. G-UNIT reports them.)');
  });

  it('fails when Vitest writes no summary, ignoring a stale one', () => {
    const s = setup(null, 1, 'none');
    mkdirSync(join(s.root, 'reports', 'coverage'), { recursive: true });
    writeFileSync(join(s.root, SUMMARY_FILE), '{}');
    expect(coverageGate(s.io)).toBe(1);
    expect(s.output()).toContain(
      'coverage: FAIL. Vitest wrote no reports/coverage/coverage-summary.json (exit code 1).',
    );
    expect(existsSync(join(s.root, 'result.json'))).toBe(false);
  });

  it('writes no result file when the runner asks for none', () => {
    const s = setup(FULL, 0, 'none');
    expect(coverageGate(s.io)).toBe(0);
    expect(existsSync(join(s.root, 'result.json'))).toBe(false);
  });

  describe('on the shared run of this gauntlet run', () => {
    /** Leaves what the shared step writes: the summary, by calling the fake Vitest, and run.json. */
    function shared(s: ReturnType<typeof setup>, runId: string, exitCode: number) {
      s.io.run(s.root, []);
      s.calls.length = 0;
      mkdirSync(join(s.root, SHARED_DIR), { recursive: true });
      writeFileSync(join(s.root, SHARED_DIR, 'run.json'), JSON.stringify({ run: runId, exitCode }));
    }

    it('judges the summary the shared run left, without running Vitest', () => {
      const s = setup(FULL);
      shared(s, 'run-1', 1);
      expect(coverageGate({ ...s.io, runId: 'run-1' }, { shared: true })).toBe(0);
      expect(s.calls).toEqual([]);
      expect(s.output()).toContain('coverage: PASS.');
      expect(s.output()).toContain('(Some tests failed. G-UNIT reports them.)');
    });

    it('fails when the shared run is from another gauntlet run', () => {
      const s = setup(FULL);
      shared(s, 'old', 0);
      expect(coverageGate({ ...s.io, runId: 'run-1' }, { shared: true })).toBe(1);
      expect(s.output()).toMatch(/coverage: FAIL\. .*no shared Vitest run/);
      expect(s.calls).toEqual([]);
    });

    it('fails when the shared run wrote no summary', () => {
      const s = setup(null);
      shared(s, 'run-1', 1);
      expect(coverageGate({ ...s.io, runId: 'run-1' }, { shared: true })).toBe(1);
      expect(s.output()).toContain(
        'coverage: FAIL. Vitest wrote no reports/coverage/coverage-summary.json (exit code 1).',
      );
    });
  });
});

describe('coverage.ts arguments', () => {
  it.each([[['--bogus']], [['--shared', '--shared']]])('exits 2 on the arguments %j', (args) => {
    const out = spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: gitRepo({}),
      encoding: 'utf8',
    });
    expect(out.status).toBe(2);
  });
});
