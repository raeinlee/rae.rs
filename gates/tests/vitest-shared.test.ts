import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coverageGate, SUMMARY_FILE } from '../scripts/coverage.ts';
import { vitestGate } from '../scripts/vitest-gate.ts';
import {
  REPORTER,
  readSharedRun,
  SHARED_DIR,
  sharedErrorsFor,
  sharedVitestRun,
} from '../scripts/vitest-shared.ts';
import { ROOT, vitestProject } from './vitest-project.ts';

const SCRIPT = join(ROOT, 'gates', 'scripts', 'vitest-shared.ts');

describe('sharedVitestRun, in process', () => {
  function setup(exitCode = 0) {
    const root = mkdtempSync(join(tmpdir(), 'shared-'));
    const calls: { args: string[]; env: NodeJS.ProcessEnv }[] = [];
    let output = '';
    const io = {
      root,
      runId: 'run-1',
      write: (text: string) => {
        output += text;
      },
      run: (_root: string, args: string[], env: NodeJS.ProcessEnv) => {
        calls.push({ args, env });
        return exitCode;
      },
    };
    return { root, io, calls, output: () => output };
  }

  it('runs every project once with coverage and a report per project', () => {
    const s = setup();
    expect(sharedVitestRun(s.io)).toBe(0);
    expect(s.calls).toEqual([
      {
        args: ['--coverage.enabled', '--reporter=dot', `--reporter=./${REPORTER}`],
        env: {
          PROPERTY_RUNS_DIR: join(s.root, SHARED_DIR, 'property-runs'),
          PROJECT_REPORTS_DIR: join(s.root, SHARED_DIR),
        },
      },
    ]);
  });

  it('records the run id and the exit code, and exits 0 even when tests failed', () => {
    const s = setup(1);
    expect(sharedVitestRun(s.io)).toBe(0);
    expect(readSharedRun(s.root, 'run-1')).toEqual({ exitCode: 1 });
    expect(s.output()).toContain('exit code 1');
  });

  it('clears the coverage and the reports of any earlier run before it starts', () => {
    const s = setup();
    for (const dir of ['reports/coverage', SHARED_DIR]) {
      mkdirSync(join(s.root, dir), { recursive: true });
      writeFileSync(join(s.root, dir, 'old.json'), '{}');
    }
    sharedVitestRun(s.io);
    expect(existsSync(join(s.root, 'reports/coverage/old.json'))).toBe(false);
    expect(existsSync(join(s.root, SHARED_DIR, 'old.json'))).toBe(false);
  });

  it('refuses to run outside a gauntlet run', () => {
    const s = setup();
    expect(sharedVitestRun({ ...s.io, runId: undefined })).toBe(2);
    expect(s.calls).toEqual([]);
  });
});

describe('readSharedRun', () => {
  const root = () => mkdtempSync(join(tmpdir(), 'shared-'));
  const record = (dir: string, data: unknown) => {
    mkdirSync(join(dir, SHARED_DIR), { recursive: true });
    writeFileSync(join(dir, SHARED_DIR, 'run.json'), JSON.stringify(data));
  };

  it('needs a run id', () => {
    expect(readSharedRun(root(), undefined)).toEqual({
      problem: expect.stringMatching(/only inside the gauntlet/),
    });
  });

  it('fails when the shared run is missing or belongs to another run', () => {
    const dir = root();
    expect(readSharedRun(dir, 'run-1')).toEqual({
      problem: expect.stringMatching(/no shared Vitest run/),
    });
    record(dir, { run: 'run-0', exitCode: 0 });
    expect(readSharedRun(dir, 'run-1')).toEqual({
      problem: expect.stringMatching(/no shared Vitest run/),
    });
    record(dir, { run: 'run-1', exitCode: 'x' });
    expect(readSharedRun(dir, 'run-1')).toEqual({
      problem: expect.stringMatching(/no shared Vitest run/),
    });
    writeFileSync(join(dir, SHARED_DIR, 'run.json'), '{ not json');
    expect(readSharedRun(dir, 'run-1')).toEqual({
      problem: expect.stringMatching(/no shared Vitest run/),
    });
  });
});

describe('sharedErrorsFor', () => {
  const root = mkdtempSync(join(tmpdir(), 'shared-'));
  mkdirSync(join(root, SHARED_DIR), { recursive: true });
  writeFileSync(
    join(root, SHARED_DIR, 'errors.json'),
    JSON.stringify([
      { message: 'in a unit file\nmore', file: join(root, 'tests/unit/a.test.ts') },
      { message: 'in a kat file', file: join(root, 'tests/kat/b.test.ts') },
      { message: 'outside every file', file: null },
    ]),
  );

  it("blames a project for errors in its own files and errors in no file, not other projects'", () => {
    expect(sharedErrorsFor(root, new Set([join(root, 'tests/unit/a.test.ts')]))).toEqual([
      'tests/unit/a.test.ts: Vitest reported an error outside any test: in a unit file',
      'Vitest reported an error outside any test file: outside every file',
    ]);
  });

  it('reads no errors when there is no file', () => {
    expect(sharedErrorsFor(mkdtempSync(join(tmpdir(), 'shared-')), new Set())).toEqual([]);
  });
});

describe('one shared run, judged by G-UNIT and G-COV', { timeout: 120_000 }, () => {
  const share = (root: string) =>
    spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      env: { ...process.env, GAUNTLET_RUN: 'run-1' },
      encoding: 'utf8',
    });

  const io = (root: string) => {
    let output = '';
    return {
      io: {
        root,
        runId: 'run-1',
        resultFile: join(root, 'result.json'),
        write: (text: string) => {
          output += text;
        },
        run: () => {
          throw new Error('a shared gate must not run Vitest');
        },
      },
      output: () => output,
    };
  };

  const test = (body: string) =>
    ["import { expect, it } from 'vitest';", `it('works', () => { ${body} });`, ''].join('\n');

  // The real path, as a gate run from the repo root sees it (macOS puts tmpdir behind a link).
  const project = (files: Record<string, string>) =>
    realpathSync(
      vitestProject(files, {
        'coverage.repo.lines': 0,
        'coverage.repo.branches': 0,
        'coverage.repo.functions': 0,
      }),
    );

  it('judges each project on its own: a failing KAT test does not fail G-UNIT', () => {
    const root = project({
      'src/lib/one.ts': 'export const one = () => 1;\n',
      'tests/unit/one.test.ts': [
        "import { expect, it } from 'vitest';",
        "import { one } from '../../src/lib/one.ts';",
        "it('is one', () => { expect(one()).toBe(1); });",
        '',
      ].join('\n'),
      'tests/kat/bad.test.ts': test('expect(1).toBe(2);'),
    });
    const out = share(root);
    expect(out.status, out.stdout + out.stderr).toBe(0);
    expect(readSharedRun(root, 'run-1')).toEqual({ exitCode: 1 });

    const unit = io(root);
    expect(vitestGate('unit', unit.io, { shared: true }), unit.output()).toBe(0);
    expect(JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'))).toMatchObject({
      metrics: { tests: 1, passed: 1 },
      problems: [],
    });

    const kat = JSON.parse(readFileSync(join(root, SHARED_DIR, 'kat.json'), 'utf8'));
    expect(kat).toMatchObject({ success: false, numTotalTests: 1 });

    const cov = io(root);
    expect(coverageGate(cov.io, { shared: true }), cov.output()).toBe(0);
    expect(existsSync(join(root, SUMMARY_FILE))).toBe(true);
    expect(cov.output()).toContain('(Some tests failed. G-UNIT reports them.)');
  });

  it('fails G-UNIT on a failing unit test and on an error a unit test file leaves behind', () => {
    const root = project({
      'tests/unit/bad.test.ts': test('expect(1).toBe(2);'),
      'tests/unit/late.test.ts': test(
        "setTimeout(() => { throw new Error('late failure'); }, 0); expect(1).toBe(1);",
      ),
      'tests/kat/ok.test.ts': test('expect(1).toBe(1);'),
    });
    share(root);
    const unit = io(root);
    expect(vitestGate('unit', unit.io, { shared: true })).toBe(1);
    const { problems } = JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    expect(problems).toEqual(
      expect.arrayContaining([
        'tests/unit/bad.test.ts: "works" failed.',
        expect.stringMatching(/late failure/),
      ]),
    );
  });

  it('does not blame G-UNIT for an error a KAT test file leaves behind', () => {
    const root = project({
      'tests/unit/ok.test.ts': test('expect(1).toBe(1);'),
      'tests/kat/late.test.ts': test(
        "setTimeout(() => { throw new Error('late failure'); }, 0); expect(1).toBe(1);",
      ),
    });
    share(root);
    const errors = JSON.parse(readFileSync(join(root, SHARED_DIR, 'errors.json'), 'utf8'));
    expect(errors).toEqual([
      {
        message: expect.stringMatching(/late failure/),
        file: join(root, 'tests/kat/late.test.ts'),
      },
    ]);
    const unit = io(root);
    expect(vitestGate('unit', unit.io, { shared: true }), unit.output()).toBe(0);
  });

  it('exits 2 outside a gauntlet run', () => {
    const out = spawnSync(process.execPath, [SCRIPT], {
      cwd: mkdtempSync(join(tmpdir(), 'shared-')),
      env: { ...process.env, GAUNTLET_RUN: '' },
      encoding: 'utf8',
    });
    expect(out.status).toBe(2);
  });
});
