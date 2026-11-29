import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  forbiddenSettingsIn,
  gateValue,
  readPropertyRuns,
  runVitest,
  type VitestReport,
  vitestGate,
} from '../scripts/vitest-gate.ts';
import { SHARED_DIR } from '../scripts/vitest-shared.ts';
import type { PropertyRun } from '../vitest/property-setup.ts';
import { ROOT, vitestProject } from './vitest-project.ts';

const SCRIPT = join(ROOT, 'gates', 'scripts', 'vitest-gate.ts');
const R = '/repo';

type Case = { title: string; status?: string; suites?: string[] };

function report(files: Record<string, Case[]>, extra: Partial<VitestReport> = {}): VitestReport {
  const testResults = Object.entries(files).map(([name, cases]) => ({
    name: `${R}/${name}`,
    status: cases.every((c) => (c.status ?? 'passed') === 'passed') ? 'passed' : 'failed',
    message: '',
    assertionResults: cases.map((c) => ({
      ancestorTitles: c.suites ?? [],
      title: c.title,
      status: c.status ?? 'passed',
    })),
  }));
  const numTotalTests = testResults.reduce((n, f) => n + f.assertionResults.length, 0);
  const success = testResults.every((f) => f.status === 'passed');
  return { success, numTotalTests, testResults, ...extra };
}

function run(file: string, test: string, fields: Partial<PropertyRun> = {}): PropertyRun {
  return { file, test, numRuns: 1000, numSkips: 0, failed: false, interrupted: false, ...fields };
}

const judge = (r: VitestReport, runs: PropertyRun[] = [], text = '') =>
  evaluate(R, r, runs, 1000, () => text);

describe('forbiddenSettingsIn', () => {
  it.each([
    ['fc.configureGlobal({ numRuns: 1 });', 'configureGlobal'],
    ['fc.resetConfigureGlobal();', 'resetConfigureGlobal'],
    ['fc.installGlobalPlugin(() => ({}));', 'installGlobalPlugin'],
    ['fc.assert(p, { noGlobalPlugins: true });', 'noGlobalPlugins'],
    ['fc.assert(p, { noDefaultPlugins: true });', 'noDefaultPlugins'],
    ["import { configureGlobal } from 'fast-check';", 'configureGlobal'],
  ])('flags %s', (code, name) => {
    expect(forbiddenSettingsIn('t.test.ts', `\n${code}\n`)).toEqual([
      `t.test.ts:2: sets fast-check's "${name}". Tests never change how properties run (ADR-0006).`,
    ]);
  });

  it('ignores the names in strings and comments', () => {
    const text = [
      "const a = 'configureGlobal';",
      '// fc.configureGlobal({ numRuns: 1 })',
      '/* noGlobalPlugins */',
      'const b = `installGlobalPlugin`;',
    ].join('\n');
    expect(forbiddenSettingsIn('t.test.ts', text)).toEqual([]);
  });

  it('allows the settings a property may choose itself', () => {
    expect(forbiddenSettingsIn('t.test.ts', 'fc.assert(p, { seed: 1, numRuns: 5000 });')).toEqual(
      [],
    );
  });
});

describe('evaluate', () => {
  it('passes when every test passes and every property ran enough cases', () => {
    const r = report({
      'tests/unit/a.test.ts': [{ title: 'a' }, { title: 'b', suites: ['s'] }],
      'tests/property/p.test.ts': [{ title: 'p', suites: ['props'] }],
    });
    const result = judge(r, [run('tests/property/p.test.ts', 'props > p', { numRuns: 1200 })]);
    expect(result).toMatchObject({ tests: 3, passed: 3, fewestRuns: 1200, problems: [] });
  });

  it('fails when no test ran', () => {
    expect(judge(report({})).problems).toEqual(['No tests ran.']);
  });

  it('fails on a failed test, naming it with its suites', () => {
    const r = report({ 'tests/unit/a.test.ts': [{ title: 't', suites: ['s'], status: 'failed' }] });
    expect(judge(r).problems).toEqual(['tests/unit/a.test.ts: "s > t" failed.']);
  });

  it.each(['skipped', 'pending', 'todo', 'disabled'])('fails on a %s test', (status) => {
    const r = report({ 'tests/unit/a.test.ts': [{ title: 't', status }] });
    expect(judge(r).problems).toEqual([
      `tests/unit/a.test.ts: "t" did not run (${status}). Tests must run.`,
    ]);
  });

  it('fails on a test file that failed to load, with the first line of its error', () => {
    const r: VitestReport = {
      success: false,
      numTotalTests: 0,
      testResults: [
        {
          name: `${R}/tests/unit/x.test.ts`,
          status: 'failed',
          message: 'Cannot find module\nstack',
          assertionResults: [],
        },
      ],
    };
    expect(judge(r).problems).toEqual([
      'No tests ran.',
      'tests/unit/x.test.ts failed to run: Cannot find module',
    ]);
  });

  it('fails when Vitest reports a failure that no test explains', () => {
    const r = report({ 'tests/unit/a.test.ts': [{ title: 't' }] }, { success: false });
    expect(judge(r).problems).toEqual(['Vitest reported a failure.']);
  });

  it('fails on a property that ran fewer cases than unit.propertyRuns', () => {
    const r = report({ 'tests/property/p.test.ts': [{ title: 'p' }] });
    const result = judge(r, [run('tests/property/p.test.ts', 'p', { numRuns: 999 })]);
    expect(result.problems).toEqual([
      'tests/property/p.test.ts: "p": a property ran 999 cases; unit.propertyRuns needs 1000.',
    ]);
    expect(result.fewestRuns).toBe(999);
  });

  it('fails on a property that failed or was interrupted, even if its test passed', () => {
    const r = report({ 'tests/property/p.test.ts': [{ title: 'p' }, { title: 'q' }] });
    const runs = [
      run('tests/property/p.test.ts', 'p', { failed: true, numRuns: 3 }),
      run('tests/property/p.test.ts', 'q', { interrupted: true, numRuns: 10 }),
    ];
    expect(judge(r, runs).problems).toEqual([
      'tests/property/p.test.ts: "p": a property failed.',
      'tests/property/p.test.ts: "q": a property was interrupted.',
    ]);
  });

  it('checks properties outside tests/property/ too', () => {
    const r = report({ 'tests/unit/a.test.ts': [{ title: 'a' }] });
    const result = judge(r, [run('tests/unit/a.test.ts', 'a', { numRuns: 5 })]);
    expect(result.problems).toHaveLength(1);
  });

  it('fails on a passing test in tests/property/ that ran no property', () => {
    const r = report({
      'tests/property/p.test.ts': [{ title: 'p' }, { title: 'q', suites: ['s'] }],
      'tests/unit/a.test.ts': [{ title: 'a' }],
    });
    const result = judge(r, [run('tests/property/p.test.ts', 'p')]);
    expect(result.problems).toEqual([
      'tests/property/p.test.ts: "s > q" is in tests/property/ but ran no property.',
    ]);
  });

  it('reports a failed property test once, as failed', () => {
    const r = report({ 'tests/property/p.test.ts': [{ title: 'p', status: 'failed' }] });
    expect(judge(r).problems).toEqual(['tests/property/p.test.ts: "p" failed.']);
  });

  it('fails on a test file that changes fast-check settings', () => {
    const r = report({ 'tests/unit/a.test.ts': [{ title: 'a' }] });
    const result = judge(r, [], 'fc.configureGlobal({ numRuns: 1 });');
    expect(result.problems).toEqual([
      `tests/unit/a.test.ts:1: sets fast-check's "configureGlobal". Tests never change how properties run (ADR-0006).`,
    ]);
  });

  it('records no fewest run count when no property ran', () => {
    expect(judge(report({ 'tests/unit/a.test.ts': [{ title: 'a' }] })).fewestRuns).toBeNull();
  });
});

describe('readPropertyRuns', () => {
  it('reads nothing from a missing directory', () => {
    expect(readPropertyRuns(join(tmpdir(), 'no-such-directory-for-gates'))).toEqual([]);
  });

  it('reads every line of every .jsonl file, skipping blank lines and other files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'runs-'));
    const a = run('a', 'x');
    const b = run('b', 'y', { numRuns: 5 });
    writeFileSync(join(dir, '1-0.jsonl'), `${JSON.stringify(a)}\n\n`);
    writeFileSync(join(dir, '2-1.jsonl'), `${JSON.stringify(b)}\n`);
    writeFileSync(join(dir, 'notes.txt'), 'not a record\n');
    expect(readPropertyRuns(dir).sort((x, y) => x.file.localeCompare(y.file))).toEqual([a, b]);
  });
});

describe('gateValue', () => {
  const base = { tests: 3, passed: 3, properties: [], fewestRuns: null, problems: [] };

  it('counts the tests', () => {
    expect(gateValue(base)).toBe('3/3 tests passed');
  });

  it('adds the properties and the fewest cases any of them ran', () => {
    const one = { ...base, properties: [run('a', 'x')], fewestRuns: 1000 };
    expect(gateValue(one)).toBe('3/3 tests passed; 1 property, fewest cases 1000');
    const two = { ...one, properties: [run('a', 'x'), run('a', 'y')] };
    expect(gateValue(two)).toBe('3/3 tests passed; 2 properties, fewest cases 1000');
  });
});

describe('vitest-gate.ts as a gate', { timeout: 120_000 }, () => {
  const gate = (root: string, project: string) => {
    const resultFile = join(root, 'result.json');
    const out = spawnSync(process.execPath, [SCRIPT, project], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });
    const result = out.status === 2 ? null : JSON.parse(readFileSync(resultFile, 'utf8'));
    return { status: out.status, stdout: out.stdout, result };
  };

  const property = (options = '') =>
    [
      "import fc from 'fast-check';",
      "import { it } from 'vitest';",
      "it('holds', () => {",
      `  fc.assert(fc.property(fc.integer(), (n) => n === n)${options});`,
      '});',
      '',
    ].join('\n');

  it('passes and records each property with the number of cases from thresholds.json', () => {
    const root = vitestProject({ 'tests/property/p.test.ts': property() });
    const { status, stdout, result } = gate(root, 'unit');
    expect(status, stdout).toBe(0);
    expect(result).toMatchObject({
      value: '1/1 tests passed; 1 property, fewest cases 1000',
      metrics: { tests: 1, passed: 1, properties: 1, fewestRuns: 1000 },
      properties: [{ file: 'tests/property/p.test.ts', test: 'holds', numRuns: 1000 }],
      problems: [],
    });
  });

  it('fails a property that runs fewer cases than thresholds.json asks', () => {
    const root = vitestProject({ 'tests/property/p.test.ts': property(', { numRuns: 10 }') });
    const { status, stdout, result } = gate(root, 'unit');
    expect(status, stdout).toBe(1);
    expect(result.problems).toEqual([
      'tests/property/p.test.ts: "holds": a property ran 10 cases; unit.propertyRuns needs 1000.',
    ]);
  });

  it('fails a property that switches off the recorder', () => {
    const root = vitestProject({
      'tests/property/p.test.ts': property(', { noGlobalPlugins: true }'),
    });
    const { status, stdout, result } = gate(root, 'unit');
    expect(status, stdout).toBe(1);
    expect(result.problems).toEqual([
      'tests/property/p.test.ts: "holds" is in tests/property/ but ran no property.',
      `tests/property/p.test.ts:4: sets fast-check's "noGlobalPlugins". Tests never change how properties run (ADR-0006).`,
    ]);
  });

  it('fails on a failing test and never honors .only', () => {
    const tests = [
      "import { it, expect } from 'vitest';",
      "it.only('passes', () => expect(1).toBe(1));",
      "it('fails', () => expect(1).toBe(2));",
      '',
    ].join('\n');
    const { status, stdout, result } = gate(vitestProject({ 'tests/kat/k.test.ts': tests }), 'kat');
    expect(status, stdout).toBe(1);
    expect(result.problems.join('\n')).toMatch(/only|did not run|failed/);
  });

  it('fails when the project has no tests', () => {
    const { status, stdout, result } = gate(vitestProject({ 'README.txt': 'x\n' }), 'kat');
    expect(status, stdout).toBe(1);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it('exits 2 on a missing or malformed project name', () => {
    const root = mkdtempSync(join(tmpdir(), 'gate-'));
    mkdirSync(join(root, 'x'));
    expect(gate(root, '').status).toBe(2);
    expect(gate(root, '../x').status).toBe(2);
  });
});

describe('vitestGate, in process', () => {
  const THRESHOLDS_TEXT = readFileSync(join(ROOT, 'gates', 'thresholds.json'), 'utf8');

  /** A root with the real thresholds, and a fake Vitest that writes what `report` returns. */
  function setup(
    write: { json?: VitestReport; runs?: PropertyRun[]; exitCode?: number } = {},
    resultFile: 'result' | 'none' = 'result',
  ) {
    const root = mkdtempSync(join(tmpdir(), 'gate-'));
    mkdirSync(join(root, 'gates'));
    writeFileSync(join(root, 'gates', 'thresholds.json'), THRESHOLDS_TEXT);
    mkdirSync(join(root, 'tests', 'property'), { recursive: true });
    writeFileSync(join(root, 'tests', 'property', 'p.test.ts'), 'export {};\n');
    const calls: { args: string[]; env: NodeJS.ProcessEnv }[] = [];
    let output = '';
    const io = {
      root,
      resultFile: resultFile === 'result' ? join(root, 'result.json') : undefined,
      write: (text: string) => {
        output += text;
      },
      run: (_root: string, args: string[], env: NodeJS.ProcessEnv) => {
        calls.push({ args, env });
        const json = args.find((a) => a.startsWith('--outputFile.json='))?.slice(18);
        if (write.json && json) writeFileSync(json, JSON.stringify(write.json));
        const dir = env.PROPERTY_RUNS_DIR;
        if (write.runs && dir) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(
            join(dir, '1-0.jsonl'),
            write.runs.map((r) => JSON.stringify(r)).join('\n'),
          );
        }
        return write.exitCode ?? 0;
      },
    };
    return { root, io, calls, output: () => output };
  }

  const passing = (root: string) =>
    ({
      success: true,
      numTotalTests: 1,
      testResults: [
        {
          name: join(root, 'tests/property/p.test.ts'),
          status: 'passed',
          message: '',
          assertionResults: [{ ancestorTitles: [], title: 'p', status: 'passed' }],
        },
      ],
    }) satisfies VitestReport;

  it('exits 2 and prints the usage on a bad project name', () => {
    const { io, calls, output } = setup();
    expect(vitestGate(undefined, io)).toBe(2);
    expect(vitestGate('Unit', io)).toBe(2);
    expect(calls).toEqual([]);
    expect(output()).toContain('usage: node gates/scripts/vitest-gate.ts <project>');
  });

  it('runs the project with a JSON report and a place for property runs', () => {
    const { root, io, calls } = setup();
    vitestGate('unit', io);
    expect(calls).toEqual([
      {
        args: [
          '--project',
          'unit',
          '--reporter=default',
          '--reporter=json',
          `--outputFile.json=${join(root, 'reports', 'vitest', 'unit.json')}`,
        ],
        env: { PROPERTY_RUNS_DIR: join(root, 'reports', 'vitest', 'unit-property-runs') },
      },
    ]);
  });

  it('passes and writes the result for the gate report', () => {
    const s = setup();
    s.io.run = (root, args, env) => {
      const json = join(root, 'reports', 'vitest', 'unit.json');
      mkdirSync(join(root, 'reports', 'vitest'), { recursive: true });
      writeFileSync(json, JSON.stringify(passing(root)));
      const dir = env.PROPERTY_RUNS_DIR ?? '';
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, '1-0.jsonl'), JSON.stringify(run('tests/property/p.test.ts', 'p')));
      return args.length > 0 ? 0 : 1;
    };
    expect(vitestGate('unit', s.io)).toBe(0);
    expect(s.output()).toContain('vitest-gate (unit): PASS. 1/1 tests passed; 1 property');
    expect(JSON.parse(readFileSync(join(s.root, 'result.json'), 'utf8'))).toMatchObject({
      value: '1/1 tests passed; 1 property, fewest cases 1000',
      metrics: { tests: 1, passed: 1, properties: 1, fewestRuns: 1000 },
      problems: [],
    });
  });

  it('writes no result file when the runner asks for none', () => {
    const s = setup({}, 'none');
    expect(vitestGate('kat', s.io)).toBe(1);
    expect(readdirSync(s.root)).not.toContain('result.json');
  });

  it('fails when Vitest writes no report, ignoring a stale one', () => {
    const s = setup({ exitCode: 1 });
    mkdirSync(join(s.root, 'reports', 'vitest'), { recursive: true });
    writeFileSync(join(s.root, 'reports', 'vitest', 'kat.json'), JSON.stringify(passing(s.root)));
    expect(vitestGate('kat', s.io)).toBe(1);
    expect(s.output()).toContain('FAIL');
    expect(s.output()).toContain('Vitest wrote no report.');
  });

  it('fails when Vitest exits non-zero although its report shows no failed test', () => {
    const s = setup();
    s.io.run = (root) => {
      mkdirSync(join(root, 'reports', 'vitest'), { recursive: true });
      const report = { ...passing(root), testResults: [] };
      writeFileSync(join(root, 'reports', 'vitest', 'kat.json'), JSON.stringify(report));
      return 3;
    };
    vitestGate('kat', s.io);
    expect(s.output()).toContain('Vitest exited with code 3 (project "kat").');
  });

  describe('on the shared run of this gauntlet run', () => {
    /** Writes what the shared step leaves in reports/vitest/shared/. */
    function shared(
      root: string,
      files: { report?: VitestReport; runs?: PropertyRun[]; runId?: string },
    ) {
      const dir = join(root, SHARED_DIR);
      mkdirSync(join(dir, 'property-runs'), { recursive: true });
      writeFileSync(
        join(dir, 'run.json'),
        JSON.stringify({ run: files.runId ?? 'run-1', exitCode: 1 }),
      );
      if (files.report) writeFileSync(join(dir, 'unit.json'), JSON.stringify(files.report));
      const lines = (files.runs ?? []).map((r) => JSON.stringify(r)).join('\n');
      writeFileSync(join(dir, 'property-runs', '1-0.jsonl'), lines);
    }

    it('judges its project from the shared run, without running Vitest or blaming its exit code', () => {
      const s = setup();
      shared(s.root, { report: passing(s.root), runs: [run('tests/property/p.test.ts', 'p')] });
      expect(vitestGate('unit', { ...s.io, runId: 'run-1' }, { shared: true })).toBe(0);
      expect(s.calls).toEqual([]);
      expect(JSON.parse(readFileSync(join(s.root, 'result.json'), 'utf8'))).toMatchObject({
        metrics: { tests: 1, passed: 1, properties: 1, fewestRuns: 1000 },
        problems: [],
      });
    });

    it("checks the properties of its own project's files and no others", () => {
      const s = setup();
      const runs = [
        run('tests/property/p.test.ts', 'p', { numRuns: 10 }),
        run('tests/kat/k.test.ts', 'k', { numRuns: 1 }),
      ];
      shared(s.root, { report: passing(s.root), runs });
      expect(vitestGate('unit', { ...s.io, runId: 'run-1' }, { shared: true })).toBe(1);
      const { problems } = JSON.parse(readFileSync(join(s.root, 'result.json'), 'utf8'));
      expect(problems).toEqual([
        'tests/property/p.test.ts: "p": a property ran 10 cases; unit.propertyRuns needs 1000.',
      ]);
    });

    it('fails when the shared run is from another gauntlet run, or there is none', () => {
      const s = setup();
      shared(s.root, {
        report: passing(s.root),
        runs: [run('tests/property/p.test.ts', 'p')],
        runId: 'old',
      });
      expect(vitestGate('unit', { ...s.io, runId: 'run-1' }, { shared: true })).toBe(1);
      expect(s.output()).toMatch(/no shared Vitest run/);
      expect(vitestGate('unit', s.io, { shared: true })).toBe(1);
      expect(s.calls).toEqual([]);
    });

    it('fails when the shared run wrote no report for its project', () => {
      const s = setup();
      shared(s.root, {});
      expect(vitestGate('unit', { ...s.io, runId: 'run-1' }, { shared: true })).toBe(1);
      expect(s.output()).toContain('Vitest wrote no report.');
    });
  });
});

describe('vitest-gate.ts arguments', () => {
  it('exits 2 on an argument other than --shared', () => {
    const out = spawnSync(process.execPath, [SCRIPT, 'unit', '--bogus'], {
      cwd: mkdtempSync(join(tmpdir(), 'gate-')),
      encoding: 'utf8',
    });
    expect(out.status).toBe(2);
  });
});

describe('runVitest', () => {
  /** A root whose node_modules/vitest/vitest.mjs is `script`. */
  function fakeVitest(script: string): string {
    const root = mkdtempSync(join(tmpdir(), 'gate-'));
    mkdirSync(join(root, 'node_modules', 'vitest'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'vitest', 'vitest.mjs'), script);
    return root;
  }

  it('runs the repo’s Vitest with the gates’ config, fixed flags, extra arguments and environment', () => {
    const root = fakeVitest(
      [
        "import { writeFileSync } from 'node:fs';",
        "writeFileSync('call.json', JSON.stringify({ argv: process.argv.slice(2), x: process.env.GATE_X, cwd: process.cwd() }));",
        'process.exit(3);',
        '',
      ].join('\n'),
    );
    expect(runVitest(root, ['--project', 'kat'], { GATE_X: 'y' })).toBe(3);
    const call = JSON.parse(readFileSync(join(root, 'call.json'), 'utf8'));
    expect(call.argv).toEqual([
      'run',
      '--config',
      'gates/vitest.config.ts',
      '--update=none',
      '--allowOnly=false',
      '--project',
      'kat',
    ]);
    expect(call.x).toBe('y');
  });

  it('returns 1 when Vitest is killed by a signal', () => {
    const root = fakeVitest("process.kill(process.pid, 'SIGKILL');\n");
    expect(runVitest(root, [], {})).toBe(1);
  });
});
