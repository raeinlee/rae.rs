import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { describe, expect, it } from 'vitest';
import {
  BDD_ENGINES,
  BROWSERS_DIR,
  ENGINES,
  engineProblems,
  forbiddenTags,
  NOJS_SPEC,
  ONE_ENGINE,
  ONE_ENGINE_SCENARIOS,
  oneEngineGrep,
  type PlaywrightReport,
  parallelArgs,
  playwrightGate,
  readEngines,
  reportProblems,
  runCli,
  STOP_AT_FIRST_FAILURE,
  scenariosIn,
  type TestRun,
  testRuns,
} from '../scripts/playwright-gate.ts';
import { type Files, gitRepo } from './git-repo.ts';

const FEATURE = [
  'Feature: F',
  '  @R-CNT-02',
  '  Scenario: One',
  '    Given a step',
  '',
  '  Scenario Outline: Two <n>',
  '    Given a step',
  '    Examples:',
  '      | n |',
  '      | 1 |',
  '      | 2 |',
  '',
].join('\n');

/** A report with these [title, project, status] runs, in one spec file. */
function report(runs: [string, string, string?][]): PlaywrightReport {
  return {
    suites: [
      {
        suites: [
          {
            specs: runs.map(([title, projectName, status = 'expected']) => ({
              title,
              tests: [{ projectName, status }],
            })),
          },
        ],
      },
    ],
    errors: [],
  };
}

type Row = [string, string, string?];

const everywhere = (prefix: string, titles: string[]): Row[] =>
  ENGINES.flatMap((engine) => titles.map((t): Row => [t, `${prefix}-${engine}`]));

/** The report a run limited to these projects writes: only their tests. */
function onlyProjects(full: PlaywrightReport, projects: string[]): PlaywrightReport {
  const keep = (suite: Suite): Suite => ({
    specs: (suite.specs ?? [])
      .map((spec) => ({
        ...spec,
        tests: spec.tests.filter((t) => projects.includes(t.projectName)),
      }))
      .filter((spec) => spec.tests.length > 0),
    suites: (suite.suites ?? []).map(keep),
  });
  return { ...full, suites: (full.suites ?? []).map(keep) };
}
type Suite = NonNullable<PlaywrightReport['suites']>[number];

/** A feature file holding one listed build-only scenario, one harness scenario and two others. */
const [LISTED] = ONE_ENGINE_SCENARIOS ?? [];
const MIXED = {
  'features/f.feature': FEATURE,
  [LISTED?.file ?? '']: [
    `Feature: ${LISTED?.feature}`,
    `  Scenario: ${LISTED?.name}`,
    '    Given a step',
    '',
  ].join('\n'),
  'features/harness/h.feature': [
    'Feature: Hook',
    '  @harness',
    '  Scenario: A hook runs',
    '    Given a step',
    '',
  ].join('\n'),
};
const ONE_ENGINE_TITLES = [LISTED?.name ?? '', 'A hook runs'];

describe('testRuns', () => {
  it('reads every test from nested suites', () => {
    expect(
      testRuns(
        report([
          ['a', 'bdd-chromium'],
          ['b', 'bdd-webkit', 'unexpected'],
        ]),
      ),
    ).toEqual([
      { title: 'a', project: 'bdd-chromium', status: 'expected' },
      { title: 'b', project: 'bdd-webkit', status: 'unexpected' },
    ]);
  });

  it('reads nothing from an empty report', () => {
    expect(testRuns({})).toEqual([]);
  });
});

describe('scenariosIn', () => {
  it('counts every scenario that runs, outline rows included, with inherited tags', () => {
    const root = gitRepo({ 'features/a/f.feature': FEATURE });
    expect(scenariosIn(root)).toEqual({
      scenarios: [
        { file: 'features/a/f.feature', feature: 'F', name: 'One', tags: ['@R-CNT-02'] },
        { file: 'features/a/f.feature', feature: 'F', name: 'Two 1', tags: [] },
        { file: 'features/a/f.feature', feature: 'F', name: 'Two 2', tags: [] },
      ],
      problems: [],
    });
  });

  it('reports a file that is not Gherkin', () => {
    const root = gitRepo({ 'features/bad.feature': 'Scenario without a feature\n' });
    const { scenarios, problems } = scenariosIn(root);
    expect(scenarios).toEqual([]);
    expect(problems[0]).toMatch(/^features\/bad\.feature is not valid Gherkin/);
  });

  it('finds nothing without a features folder', () => {
    expect(scenariosIn(gitRepo({ 'a.txt': 'a\n' }))).toEqual({ scenarios: [], problems: [] });
  });
});

describe('forbiddenTags', () => {
  it.each(['@skip', '@fixme', '@only', '@fail', '@SKIP'])('fails a scenario tagged %s', (tag) => {
    expect(
      forbiddenTags([
        { file: 'features/f.feature', feature: 'F', name: 'S', tags: ['@R-CNT-02', tag] },
      ]),
    ).toEqual([
      `features/f.feature: "S" is tagged ${tag}. Every scenario must run and pass (ADR-0008).`,
    ]);
  });

  it('allows other tags', () => {
    expect(
      forbiddenTags([
        { file: 'f', feature: 'F', name: 'S', tags: ['@harness', '@slow', '@skipped-later'] },
      ]),
    ).toEqual([]);
  });
});

describe('engineProblems', () => {
  const runs = (rows: [string, string, string?][]): TestRun[] => testRuns(report(rows));

  it('passes when every engine ran the expected titles and all passed', () => {
    expect(
      engineProblems('e2e', runs(everywhere('e2e', ['/', '/404.html'])), {
        titles: ['/404.html', '/'],
      }),
    ).toEqual([]);
  });

  it('passes when every engine ran the expected number of tests', () => {
    expect(engineProblems('bdd', runs(everywhere('bdd', ['a', 'b'])), { count: 2 })).toEqual([]);
  });

  it('fails an engine that ran nothing, as when its project is left out', () => {
    const only = runs([
      ['a', 'bdd-chromium'],
      ['a', 'bdd-firefox'],
    ]);
    expect(engineProblems('bdd', only, { count: 1 })).toEqual([
      'bdd-webkit: ran 0 test(s), expected 1.',
    ]);
  });

  it('fails a failed or skipped test, naming the engine', () => {
    const rows = everywhere('bdd', ['a']);
    rows[0] = ['a', 'bdd-chromium', 'unexpected'];
    const all: [string, string, string?][] = [...rows, ['b', 'bdd-firefox', 'skipped']];
    expect(engineProblems('bdd', runs(all), { count: 1 })).toEqual([
      'bdd-chromium: "a" failed.',
      'bdd-firefox: "b" was skipped.',
      'bdd-firefox: ran 2 test(s), expected 1.',
    ]);
  });

  it('fails a flaky test: it passed only on a retry', () => {
    const rows: [string, string, string?][] = [...everywhere('bdd', ['a'])];
    rows[1] = ['a', 'bdd-firefox', 'flaky'];
    expect(engineProblems('bdd', runs(rows), { count: 1 })).toEqual(['bdd-firefox: "a" failed.']);
  });

  it('fails when a route has no test, naming every expected route', () => {
    expect(
      engineProblems('e2e', runs(everywhere('e2e', ['/'])), { titles: ['/', '/about/'] })[0],
    ).toBe('e2e-chromium: ran 1 test(s), expected 2: /, /about/.');
    expect(engineProblems('e2e', [], { titles: [] })).toEqual([]);
  });
});

describe('reportProblems', () => {
  it('reports errors outside tests, by their first line', () => {
    const r: PlaywrightReport = { errors: [{ message: 'Error: port 4321 is in use\nstack' }, {}] };
    expect(reportProblems('bdd', r, [])).toEqual([
      'Playwright: Error: port 4321 is in use',
      'Playwright: ',
    ]);
  });

  it('reports a project that is not one of the three engines', () => {
    const runs = testRuns(
      report([
        ['a', 'bdd-chromium'],
        ['a', 'bdd-edge'],
        ['b', 'bdd-edge'],
      ]),
    );
    expect(reportProblems('bdd', {}, runs)).toEqual([
      'ran in project "bdd-edge", which is not one of chromium, firefox, webkit.',
    ]);
  });

  it('reports an engine outside the selection as a stray too, when a run covers only some engines', () => {
    const runs = testRuns(
      report([
        ['a', 'bdd-firefox'],
        ['a', 'bdd-chromium'],
      ]),
    );
    expect(reportProblems('bdd', {}, runs, ['firefox'])).toEqual([
      'ran in project "bdd-chromium", which is not one of firefox.',
    ]);
  });
});

describe('readEngines (ADR-0089)', () => {
  it('selects every engine when BDD_ENGINES is unset or empty, as a local run and the other CI jobs have it', () => {
    for (const env of [{}, { [BDD_ENGINES]: '' }, { [BDD_ENGINES]: ' ' }]) {
      expect(readEngines(env)).toEqual({ engines: [...ENGINES], selected: false, problem: null });
    }
  });

  it('selects the engines BDD_ENGINES names, in the order of ENGINES', () => {
    expect(readEngines({ [BDD_ENGINES]: 'webkit, firefox' })).toEqual({
      engines: ['firefox', 'webkit'],
      selected: true,
      problem: null,
    });
  });

  it('refuses an engine that is not one of the three, or one named twice', () => {
    expect(readEngines({ [BDD_ENGINES]: 'chromium,edge' }).problem).toBe(
      'BDD_ENGINES names "edge", which is not one of chromium, firefox, webkit.',
    );
    expect(readEngines({ [BDD_ENGINES]: 'firefox,firefox' }).problem).toBe(
      'BDD_ENGINES names "firefox" twice.',
    );
  });
});

describe('playwrightGate, in process', () => {
  type Call = { script: string; args: string[]; env: NodeJS.ProcessEnv };

  /** A repo and a fake runner. `playwright` is the report the fake Playwright writes, or null. */
  function setup(
    files: Files,
    options: {
      playwright?: PlaywrightReport | null;
      status?: number;
      bddgen?: number;
      env?: NodeJS.ProcessEnv;
    } = {},
  ) {
    const root = gitRepo(files);
    const calls: Call[] = [];
    let output = '';
    const io = {
      root,
      env: options.env ?? {},
      resultFile: join(root, 'result.json') as string | undefined,
      write: (text: string) => {
        output += text;
      },
      run: (_root: string, script: string, args: string[], env: NodeJS.ProcessEnv) => {
        calls.push({ script, args, env });
        if (script.includes('playwright-bdd')) return options.bddgen ?? 0;
        const json = env.PLAYWRIGHT_JSON_OUTPUT_FILE;
        if (json && options.playwright !== null && args[0] === 'test') {
          const projects = args.filter((a) => a.startsWith('--project=')).map((a) => a.slice(10));
          mkdirSync(dirname(json), { recursive: true });
          writeFileSync(json, JSON.stringify(onlyProjects(options.playwright ?? {}, projects)));
        }
        return options.status ?? 0;
      },
    };
    const result = () => JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    return { root, io, calls, output: () => output, result };
  }

  const DIST = {
    'dist/index.html': '<html></html>',
    'dist/404.html': '<html></html>',
    'dist/robots.txt': 'x',
  };

  it('installs the three engines into the cache, with system libraries only on Linux CI', () => {
    const local = setup({});
    expect(playwrightGate('install', local.io)).toBe(0);
    expect(local.calls).toEqual([
      {
        script: 'node_modules/@playwright/test/cli.js',
        args: ['install', 'chromium', 'firefox', 'webkit'],
        env: { PLAYWRIGHT_BROWSERS_PATH: join(local.root, BROWSERS_DIR) },
      },
    ]);
    const ci = setup({}, { env: { CI: 'true' } });
    playwrightGate('install', ci.io);
    const withDeps = process.platform === 'linux';
    expect(ci.calls[0]?.args.includes('--with-deps')).toBe(withDeps);
  });

  const INSTALLED = {
    'node_modules/@playwright/test/package.json': JSON.stringify({ version: '1.65.1' }),
  };

  it('installs no system libraries in the CI image, whose libraries are for the installed Playwright', () => {
    const s = setup(INSTALLED, { env: { CI: 'true', RS_RAE_CI_PLAYWRIGHT: '1.65.1' } });
    expect(playwrightGate('install', s.io)).toBe(0);
    expect(s.calls).toEqual([
      {
        script: 'node_modules/@playwright/test/cli.js',
        args: ['install', 'chromium', 'firefox', 'webkit'],
        env: { PLAYWRIGHT_BROWSERS_PATH: join(s.root, BROWSERS_DIR) },
      },
    ]);
  });

  it('fails, installing nothing, when the CI image was built for another Playwright', () => {
    const s = setup(INSTALLED, { env: { CI: 'true', RS_RAE_CI_PLAYWRIGHT: '1.64.0' } });
    expect(playwrightGate('install', s.io)).toBe(1);
    expect(s.calls).toEqual([]);
    expect(s.output()).toContain('1.64.0');
    expect(s.output()).toContain('1.65.1');
  });

  it('fails, installing nothing, in the CI image when Playwright is not installed', () => {
    const s = setup({}, { env: { CI: 'true', RS_RAE_CI_PLAYWRIGHT: '1.65.1' } });
    expect(playwrightGate('install', s.io)).toBe(1);
    expect(s.calls).toEqual([]);
    expect(s.output()).toContain('1.65.1');
  });

  it('fails, installing nothing, when the CI image names no exact Playwright version', () => {
    for (const value of ['', '^1.65.1', '1.65', 'latest', ' 1.65.1']) {
      const s = setup(INSTALLED, { env: { CI: 'true', RS_RAE_CI_PLAYWRIGHT: value } });
      expect(playwrightGate('install', s.io)).toBe(1);
      expect(s.calls).toEqual([]);
      expect(s.output()).toContain('RS_RAE_CI_PLAYWRIGHT');
      expect(s.output()).toContain(`"${value}"`);
    }
  });

  it('fails, installing nothing, in the CI image when the installed Playwright cannot be read', () => {
    const s = setup(
      { 'node_modules/@playwright/test/package.json': '{ not json' },
      { env: { CI: 'true', RS_RAE_CI_PLAYWRIGHT: '1.65.1' } },
    );
    expect(playwrightGate('install', s.io)).toBe(1);
    expect(s.calls).toEqual([]);
    expect(s.output()).toContain('node_modules/@playwright/test/package.json');
    expect(s.output()).toContain('1.65.1');
  });

  it('exits 2 and prints the usage for an unknown command', () => {
    const s = setup({});
    expect(playwrightGate('vis', s.io)).toBe(2);
    expect(playwrightGate(undefined, s.io)).toBe(2);
    expect(s.output()).toContain('usage: node gates/scripts/playwright-gate.ts <install|bdd|nojs>');
  });

  it('G-BDD: generates the tests, runs every scenario in Chromium, and the rest in Firefox and WebKit', () => {
    const s = setup(MIXED, {
      playwright: report([
        ...everywhere('bdd', ['One', 'Ex 1', 'Ex 2']),
        ...ONE_ENGINE_TITLES.map((t): Row => [t, `bdd-${ONE_ENGINE}`]),
      ]),
    });
    expect(playwrightGate('bdd', s.io)).toBe(0);
    expect(s.calls.map((c) => [c.script, ...c.args])).toEqual([
      ['node_modules/playwright-bdd/dist/cli/index.js'],
      [
        'node_modules/@playwright/test/cli.js',
        'test',
        '--project=bdd-chromium',
        ...parallelArgs(),
        '--reporter=list,json',
      ],
      [
        'node_modules/@playwright/test/cli.js',
        'test',
        '--project=bdd-firefox',
        '--project=bdd-webkit',
        '--grep-invert',
        oneEngineGrep([
          {
            file: LISTED?.file ?? '',
            feature: LISTED?.feature ?? '',
            name: LISTED?.name ?? '',
            tags: [],
          },
          {
            file: 'features/harness/h.feature',
            feature: 'Hook',
            name: 'A hook runs',
            tags: ['@harness'],
          },
        ]),
        ...parallelArgs(),
        '--reporter=list,json',
      ],
    ]);
    expect(s.calls[1]?.env).toEqual({
      PLAYWRIGHT_BROWSERS_PATH: join(s.root, BROWSERS_DIR),
      PLAYWRIGHT_JSON_OUTPUT_FILE: join(s.root, 'reports', 'playwright', 'bdd-chromium.json'),
    });
    expect(s.calls[2]?.env.PLAYWRIGHT_JSON_OUTPUT_FILE).toBe(
      join(s.root, 'reports', 'playwright', 'bdd-other-engines.json'),
    );
    const value =
      '5 scenario(s) in chromium; 3 of them in firefox, webkit too, and 2 that open no browser in chromium only';
    expect(s.output()).toContain(`bdd: PASS. ${value}.`);
    expect(s.result()).toEqual({
      value,
      metrics: { scenarios: 5, engines: 3, chromiumOnly: 2 },
      problems: [],
    });
  });

  it('G-BDD: fails when Firefox or WebKit runs a one-engine scenario, or Chromium misses one', () => {
    const s = setup(MIXED, {
      playwright: report([
        ...everywhere('bdd', ['One', 'Ex 1', 'Ex 2', 'A hook runs']),
        [LISTED?.name ?? '', 'bdd-firefox'],
      ]),
    });
    expect(playwrightGate('bdd', s.io)).toBe(1);
    expect(s.result().problems).toEqual([
      'bdd-chromium: ran 4 test(s), expected 5.',
      'bdd-firefox: ran 5 test(s), expected 3.',
      'bdd-webkit: ran 4 test(s), expected 3.',
    ]);
  });

  it('G-BDD: runs Firefox and WebKit without a filter when every scenario needs a browser', () => {
    const s = setup(
      { 'features/f.feature': FEATURE },
      { playwright: report(everywhere('bdd', ['One', 'Ex 1', 'Ex 2'])) },
    );
    expect(playwrightGate('bdd', s.io)).toBe(0);
    expect(s.calls[2]?.args).toEqual([
      'test',
      '--project=bdd-firefox',
      '--project=bdd-webkit',
      ...parallelArgs(),
      '--reporter=list,json',
    ]);
    expect(s.result().value).toBe(
      '3 scenario(s) in chromium; 3 of them in firefox, webkit too, and 0 that open no browser in chromium only',
    );
  });

  it('G-BDD: fails when either run writes no report', () => {
    const s = setup({ 'features/f.feature': FEATURE }, { playwright: null, status: 1 });
    expect(playwrightGate('bdd', s.io)).toBe(1);
    expect(s.result().problems.slice(0, 2)).toEqual([
      'Playwright wrote no JSON report (exit code 1).',
      'Playwright wrote no JSON report (exit code 1).',
    ]);
  });

  it('G-BDD: fails on a missing scenario, a forbidden tag, a failed bddgen, and no scenarios', () => {
    const tagged = FEATURE.replace('  @R-CNT-02', '  @R-CNT-02 @fixme');
    const s = setup(
      { 'features/f.feature': tagged },
      { playwright: report(everywhere('bdd', ['One'])), bddgen: 1 },
    );
    expect(playwrightGate('bdd', s.io)).toBe(1);
    expect(s.result().problems).toEqual([
      'features/f.feature: "One" is tagged @fixme. Every scenario must run and pass (ADR-0008).',
      'bddgen could not generate the tests.',
      'bdd-chromium: ran 1 test(s), expected 3.',
      'bdd-firefox: ran 1 test(s), expected 3.',
      'bdd-webkit: ran 1 test(s), expected 3.',
    ]);
    const empty = setup({ 'a.txt': 'a\n' }, { playwright: report([]) });
    expect(playwrightGate('bdd', empty.io)).toBe(1);
    expect(empty.result().problems[0]).toBe('features/ holds no scenario.');
  });

  it('G-BDD with BDD_ENGINES=chromium: runs every scenario in Chromium only, and records the selection', () => {
    const s = setup(MIXED, {
      env: { [BDD_ENGINES]: 'chromium' },
      playwright: report([
        ...everywhere('bdd', ['One', 'Ex 1', 'Ex 2']),
        ...ONE_ENGINE_TITLES.map((t): Row => [t, `bdd-${ONE_ENGINE}`]),
      ]),
    });
    expect(playwrightGate('bdd', s.io)).toBe(0);
    expect(s.calls.map((c) => c.args.filter((a) => a.startsWith('--project=')))).toEqual([
      [],
      ['--project=bdd-chromium'],
    ]);
    const value = '5 scenario(s) in chromium, the part of G-BDD that BDD_ENGINES=chromium selects';
    expect(s.result()).toEqual({
      value,
      metrics: { scenarios: 5, engines: 1, chromiumOnly: 2 },
      problems: [],
      selection: { engines: ['chromium'] },
    });
  });

  it('G-BDD with BDD_ENGINES=firefox: runs only the scenarios that open a browser, in Firefox only', () => {
    const s = setup(MIXED, {
      env: { [BDD_ENGINES]: 'firefox' },
      playwright: report(everywhere('bdd', ['One', 'Ex 1', 'Ex 2'])),
    });
    expect(playwrightGate('bdd', s.io)).toBe(0);
    expect(s.calls).toHaveLength(2);
    expect(s.calls[1]?.args.slice(0, 3)).toEqual([
      'test',
      '--project=bdd-firefox',
      '--grep-invert',
    ]);
    expect(s.result()).toMatchObject({
      value: '3 scenario(s) in firefox, the part of G-BDD that BDD_ENGINES=firefox selects',
      selection: { engines: ['firefox'] },
      problems: [],
    });
  });

  it('G-BDD with BDD_ENGINES=firefox,webkit: runs both in one run, and judges each', () => {
    const s = setup(MIXED, {
      env: { [BDD_ENGINES]: 'firefox,webkit' },
      playwright: report([...everywhere('bdd', ['One', 'Ex 1']), ['Ex 2', 'bdd-firefox']]),
    });
    expect(playwrightGate('bdd', s.io)).toBe(1);
    expect(s.calls[1]?.args.slice(0, 3)).toEqual([
      'test',
      '--project=bdd-firefox',
      '--project=bdd-webkit',
    ]);
    expect(s.result().problems).toEqual(['bdd-webkit: ran 2 test(s), expected 3.']);
  });

  it('G-BDD with BDD_ENGINES: still fails a forbidden tag, and refuses a bad selection without running', () => {
    const tagged = FEATURE.replace('  @R-CNT-02', '  @R-CNT-02 @skip');
    const s = setup(
      { 'features/f.feature': tagged },
      {
        env: { [BDD_ENGINES]: 'webkit' },
        playwright: report(everywhere('bdd', ['One', 'Ex 1', 'Ex 2'])),
      },
    );
    expect(playwrightGate('bdd', s.io)).toBe(1);
    expect(s.result().problems).toEqual([
      'features/f.feature: "One" is tagged @skip. Every scenario must run and pass (ADR-0008).',
    ]);
    const bad = setup({ 'features/f.feature': FEATURE }, { env: { [BDD_ENGINES]: 'edge' } });
    expect(playwrightGate('bdd', bad.io)).toBe(1);
    expect(bad.calls).toEqual([]);
    expect(bad.result().problems).toEqual([
      'BDD_ENGINES names "edge", which is not one of chromium, firefox, webkit.',
    ]);
  });

  describe("in G-SELF's patch run, which stops at the first failure (ADR-0091)", () => {
    const failFast = { [STOP_AT_FIRST_FAILURE]: '1' };
    const full = () =>
      report([
        ...everywhere('bdd', ['One', 'Ex 1', 'Ex 2']),
        ...ONE_ENGINE_TITLES.map((t): Row => [t, `bdd-${ONE_ENGINE}`]),
      ]);

    it('passes --max-failures=1 to each Playwright run, and still passes a complete, passing run', () => {
      const s = setup(MIXED, { env: failFast, playwright: full() });
      expect(playwrightGate('bdd', s.io)).toBe(0);
      const tests = s.calls.filter((c) => c.args[0] === 'test');
      expect(tests).toHaveLength(2);
      for (const c of tests) expect(c.args).toContain('--max-failures=1');
      expect(s.result().value).toMatch(/, stopping at the first failure \(G-SELF's patch run\)$/);
    });

    it('never stops early in a normal run, or in G-NOJS', () => {
      const normal = setup(MIXED, { playwright: full() });
      expect(playwrightGate('bdd', normal.io)).toBe(0);
      for (const c of normal.calls) expect(c.args).not.toContain('--max-failures=1');
      const other = setup(MIXED, { env: { [STOP_AT_FIRST_FAILURE]: 'yes' }, playwright: full() });
      expect(playwrightGate('bdd', other.io)).toBe(0);
      for (const c of other.calls) expect(c.args).not.toContain('--max-failures=1');
      const nojs = setup(DIST, {
        env: failFast,
        playwright: report(everywhere('e2e', ['/', '/404.html'])),
      });
      expect(playwrightGate('nojs', nojs.io)).toBe(0);
      expect(nojs.calls[0]?.args).not.toContain('--max-failures=1');
    });

    it('fails a run cut short, for its failure and for every scenario it never ran, and starts no other engine', () => {
      const s = setup(MIXED, {
        env: failFast,
        playwright: report([['One', 'bdd-chromium', 'unexpected']]),
        status: 1,
      });
      expect(playwrightGate('bdd', s.io)).toBe(1);
      expect(s.calls.filter((c) => c.args[0] === 'test')).toHaveLength(1);
      expect(s.result().problems).toEqual([
        'bdd-chromium: "One" failed.',
        'bdd-chromium: ran 1 test(s), expected 5.',
        'bdd-firefox: ran 0 test(s), expected 3.',
        'bdd-webkit: ran 0 test(s), expected 3.',
      ]);
    });

    it('fails a one-engine part cut short, which ran fewer scenarios than its engine must', () => {
      const s = setup(MIXED, {
        env: { ...failFast, [BDD_ENGINES]: 'webkit' },
        playwright: report([
          ['One', 'bdd-webkit', 'unexpected'],
          ['Ex 1', 'bdd-webkit', 'skipped'],
        ]),
        status: 1,
      });
      expect(playwrightGate('bdd', s.io)).toBe(1);
      expect(s.result().problems).toEqual([
        'bdd-webkit: "One" failed.',
        'bdd-webkit: "Ex 1" was skipped.',
        'bdd-webkit: ran 2 test(s), expected 3.',
      ]);
    });

    // Stopping early only ever removes tests from a run, so it cannot turn a failing gate into a
    // passing one: every way G-BDD fails without it, it fails with it too.
    const failing: [string, Row[], number][] = [
      ['a failed scenario', [['One', 'bdd-chromium', 'unexpected']], 1],
      ['a skipped scenario', [['Ex 1', 'bdd-firefox', 'skipped']], 0],
      ['an interrupted scenario', [['Ex 2', 'bdd-webkit', 'interrupted']], 1],
      ['a flaky scenario', [['One', 'bdd-webkit', 'flaky']], 0],
    ];
    it.each(failing)('fails with %s whether or not it stops early', (_, rows, status) => {
      const replaced = (base: Row[]) =>
        base.map((row) => rows.find((r) => r[0] === row[0] && r[1] === row[1]) ?? row);
      const base: Row[] = [
        ...everywhere('bdd', ['One', 'Ex 1', 'Ex 2']),
        ...ONE_ENGINE_TITLES.map((t): Row => [t, `bdd-${ONE_ENGINE}`]),
      ];
      const verdicts = [{}, failFast].map((env) => {
        const s = setup(MIXED, { env, playwright: report(replaced(base)), status });
        return { code: playwrightGate('bdd', s.io), problems: s.result().problems.length };
      });
      for (const v of verdicts) expect(v.code).toBe(1);
      for (const v of verdicts) expect(v.problems).toBeGreaterThan(0);
    });
  });

  it('G-NOJS: runs the no-JS spec in the three e2e projects, one test per page', () => {
    const s = setup(DIST, { playwright: report(everywhere('e2e', ['/', '/404.html'])) });
    expect(playwrightGate('nojs', s.io)).toBe(0);
    expect(s.calls[0]?.args).toEqual([
      'test',
      NOJS_SPEC,
      '--project=e2e-chromium',
      '--project=e2e-firefox',
      '--project=e2e-webkit',
      ...parallelArgs(),
      '--reporter=list,json',
    ]);
    expect(s.result()).toEqual({
      value: '2 page(s) without JavaScript in chromium, firefox, webkit',
      metrics: { pages: 2, engines: 3, routes: ['/', '/404.html'] },
      problems: [],
    });
  });

  it('G-NOJS: fails when a page has no passing test', () => {
    const rows = everywhere('e2e', ['/', '/404.html']);
    rows[0] = ['/', 'e2e-chromium', 'unexpected'];
    const s = setup(DIST, { playwright: report(rows), status: 1 });
    expect(playwrightGate('nojs', s.io)).toBe(1);
    expect(s.result().problems).toEqual(['e2e-chromium: "/" failed.']);
  });

  it('fails when Playwright writes no report, or exits non-zero with nothing else wrong', () => {
    const none = setup(DIST, { playwright: null, status: 1 });
    expect(playwrightGate('nojs', none.io)).toBe(1);
    expect(none.result().problems).toEqual(['Playwright wrote no JSON report (exit code 1).']);
    const odd = setup(DIST, {
      playwright: report(everywhere('e2e', ['/', '/404.html'])),
      status: 3,
    });
    expect(playwrightGate('nojs', odd.io)).toBe(1);
    expect(odd.result().problems).toEqual(['Playwright exited with code 3.']);
  });

  it('fails, with the reason, when dist/ is missing', () => {
    const s = setup({ 'a.txt': 'a\n' });
    s.io.resultFile = undefined;
    expect(playwrightGate('nojs', s.io)).toBe(1);
    expect(s.output()).toMatch(/nojs: FAIL\. could not run\.\n {2}- dist\/ is missing/);
  });
});

describe('oneEngineGrep', () => {
  const at = (feature: string, name: string, tags: string[] = []) =>
    `bdd-firefox features/x.feature.spec.js ${feature} ${name}${tags.map((t) => ` ${t}`).join('')}`;
  const grep = new RegExp(
    oneEngineGrep([
      { file: 'f', feature: 'Builds (v2)', name: 'A build fails? Yes.', tags: [] },
      { file: 'h', feature: 'Hook', name: 'Anything', tags: ['@harness'] },
    ]),
  );

  it('matches a listed scenario by its feature and name, special characters and all', () => {
    expect(grep.test(at('Builds (v2)', 'A build fails? Yes.'))).toBe(true);
    expect(grep.test(at('Builds (v2)', 'A build fails? Yes.', ['@R-CNT-01']))).toBe(true);
  });

  it('matches every scenario tagged @harness', () => {
    expect(grep.test(at('Other', 'Any title', ['@harness']))).toBe(true);
    expect(grep.test(at('Other', 'Any title', ['@R-X', '@harness']))).toBe(true);
  });

  it('matches no other scenario, even one whose name starts the same way', () => {
    expect(grep.test(at('Builds (v2)', 'A build fails? Yes. And more'))).toBe(false);
    expect(grep.test(at('Builds (v2)', 'A build fails'))).toBe(false);
    expect(grep.test(at('Builds (v3)', 'A build fails? Yes.'))).toBe(false);
    expect(grep.test(at('Other', 'Any title', ['@harness-like']))).toBe(false);
  });

  it('lists only scenarios that exist, in the feature files they name', () => {
    const { scenarios } = scenariosIn(join(import.meta.dirname, '..', '..'));
    for (const listed of ONE_ENGINE_SCENARIOS) {
      expect(scenarios).toContainEqual(expect.objectContaining(listed));
    }
  });
});

/** The fixtures that open a browser page: a step that takes one opens a page (ADR-0059, ADR-0098). */
const PAGE_FIXTURES = ['visitor', 'page', 'context', 'browser'];
const REPO = join(import.meta.dirname, '..', '..');
const STEPS_DIR = join(REPO, 'tests', 'bdd', 'steps');

/** The cucumber-expressions that playwright-bdd itself matches steps with, so the match is its own. */
interface Expressions {
  CucumberExpression: new (
    expression: string,
    registry: unknown,
  ) => { match(text: string): unknown[] | null };
  ParameterTypeRegistry: new () => unknown;
}
const expressions = createRequire(createRequire(import.meta.url).resolve('playwright-bdd'))(
  '@cucumber/cucumber-expressions',
) as Expressions;

interface StepDefinition {
  at: string;
  /** A Cucumber expression, or a regular expression written as one. */
  pattern: string | RegExp;
  /** The fixtures its callback takes, or null when the callback is not written inline. */
  fixtures: string[] | null;
}

/**
 * Every Given, When and Then in tests/bdd/steps/ with its pattern and the fixtures its callback
 * destructures. A string pattern with an interpolation (`${…}`) matches any text in its place.
 */
function stepDefinitions(): StepDefinition[] {
  const call =
    /\b(?:Given|When|Then)\(\s*(?:(['"`])((?:\\.|(?!\1)[^\\])*)\1|\/((?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])+)\/)\s*,\s*(?:async\s*)?(?:\(([^)]*)\)\s*=>)?/g;
  return readdirSync(STEPS_DIR, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts'))
    .flatMap((path) => {
      const source = readFileSync(join(STEPS_DIR, path), 'utf8');
      return [...source.matchAll(call)].map((m) => ({
        at: `${path}:${source.slice(0, m.index).split('\n').length}`,
        pattern: m[3] === undefined ? stringPattern(m[2] ?? '') : new RegExp(m[3]),
        fixtures: fixturesTaken(m[4]),
      }));
    });
}

/** A string pattern as written, without escapes; an interpolation becomes an anonymous parameter. */
const stringPattern = (text: string) => text.replace(/\$\{[^}]*\}/g, '{}').replace(/\\(.)/g, '$1');

/** The names a callback's first parameter destructures; null when there is no inline callback. */
function fixturesTaken(params: string | undefined): string[] | null {
  if (params === undefined) return null;
  const first = /^\s*\{([^}]*)\}/.exec(params)?.[1] ?? '';
  return first
    .split(',')
    .map((p) => (p.split(':')[0] ?? '').trim())
    .filter((p) => p !== '');
}

/** The text of each step of a scenario, without its keyword. */
function stepsOf(listed: { file: string; name: string }): string[] {
  let next = 0;
  const newId = () => String(next++);
  const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
  const doc = parser.parse(readFileSync(join(REPO, listed.file), 'utf8'));
  const pickle = compile(doc, listed.file, newId).find((p) => p.name === listed.name);
  return pickle?.steps.map((s) => s.text) ?? [];
}

describe('ONE_ENGINE_SCENARIOS (ADR-0059, ADR-0098)', () => {
  const definitions = stepDefinitions();
  const registry = new expressions.ParameterTypeRegistry();
  const matching = (text: string) =>
    definitions.filter((d) =>
      d.pattern instanceof RegExp
        ? d.pattern.test(text)
        : new expressions.CucumberExpression(d.pattern, registry).match(text),
    );
  /** Why a scenario's steps may open a page: each step must match one definition, written inline, that takes no page fixture. */
  const pageProblems = (scenario: { file: string; name: string }): string[] => {
    const steps = stepsOf(scenario);
    if (steps.length === 0) return [`${scenario.file}: "${scenario.name}" has no steps`];
    return steps.flatMap((text) => {
      const where = `${scenario.file}: "${scenario.name}", step "${text}"`;
      const found = matching(text);
      if (found.length !== 1) return [`${where} matches ${found.length} step definitions`];
      const [{ at, fixtures }] = found as [StepDefinition];
      if (fixtures === null) return [`${where} has no inline callback (${at})`];
      const opens = fixtures.filter((f) => PAGE_FIXTURES.includes(f));
      return opens.length === 0 ? [] : [`${where} takes ${opens.join(', ')} (${at})`];
    });
  };

  it('reads every step definition in tests/bdd/steps/', () => {
    const calls = readdirSync(STEPS_DIR, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.ts'))
      .flatMap((path) => [
        ...readFileSync(join(STEPS_DIR, path), 'utf8').matchAll(/\b(?:Given|When|Then)\(/g),
      ]);
    expect(definitions).toHaveLength(calls.length);
  });

  it('lists only scenarios none of whose steps opens a page', () => {
    expect(ONE_ENGINE_SCENARIOS.flatMap(pageProblems)).toEqual([]);
  });

  it('finds the step that opens a page in a scenario that builds and then opens one', () => {
    const scenario = {
      file: 'features/site/posts.feature',
      name: 'Maths and code in a post render without a script',
    };
    expect(pageProblems(scenario).join('\n')).toMatch(/takes visitor/);
  });
});

describe('parallelArgs', () => {
  it('runs one Playwright worker per CPU of this machine, with every test free to run on any worker', () => {
    expect(parallelArgs()).toEqual([`--workers=${availableParallelism()}`, '--fully-parallel']);
  });
});

describe('runCli', () => {
  it('runs a script from the repo with extra environment and returns its exit code', () => {
    const root = gitRepo({
      'tool.mjs':
        "import { writeFileSync } from 'node:fs';\nwriteFileSync('out.json', JSON.stringify({ argv: process.argv.slice(2), x: process.env.GATE_X }));\nprocess.exit(4);\n",
    });
    expect(runCli(root, 'tool.mjs', ['a', 'b'], { GATE_X: 'y' })).toBe(4);
    expect(JSON.parse(readFileSync(join(root, 'out.json'), 'utf8'))).toEqual({
      argv: ['a', 'b'],
      x: 'y',
    });
  });

  it('returns 1 when the process is killed by a signal', () => {
    const root = gitRepo({ 'tool.mjs': "process.kill(process.pid, 'SIGKILL');\n" });
    expect(runCli(root, 'tool.mjs', [], {})).toBe(1);
  });
});
