import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  A11Y_SPEC,
  axeProblems,
  type BrowserIo,
  browserCases,
  browserGate,
  type CaseResult,
  caseResults,
  maxDiffRatio,
  NEW_BASELINES_DIR,
  NOT_FOUND_ADDRESS,
  newBaselines,
  screenshotName,
  VISUAL_SPEC,
  VISUAL_VIEWS,
} from '../scripts/browser-gate.ts';
import {
  BROWSERS_DIR,
  ENGINES,
  type PlaywrightReport,
  parallelArgs,
} from '../scripts/playwright-gate.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const THRESHOLDS = readFileSync(join(ROOT, 'gates', 'thresholds.json'), 'utf8');
const DIST = {
  'dist/index.html': '<html></html>',
  'dist/404.html': '<html></html>',
  'dist/a.css': 'x',
};

const axe = (violations: unknown[] = [], toolOptions: object = { reporter: 'v1' }) => ({
  name: 'axe-results',
  contentType: 'application/json',
  body: Buffer.from(JSON.stringify({ violations, toolOptions })).toString('base64'),
});

/** A report with one test per [title, project, status, attachments]. */
function report(rows: [string, string, string?, object[]?][]): PlaywrightReport {
  return {
    suites: [
      {
        specs: rows.map(([title, projectName, status = 'expected', attachments = []]) => ({
          title,
          tests: [{ projectName, status, results: [{ status: 'passed', attachments }] }],
        })),
      },
    ],
  };
}

describe('browserCases', () => {
  it('checks every page in both themes at both widths, the not-found page at an unknown address', () => {
    const root = gitRepo(DIST);
    const cases = browserCases(join(root, 'dist'));
    expect(cases.map((c) => [c.title, c.address, c.screenshot])).toEqual([
      ['/ light 375px', '/', 'index-light-375.png'],
      ['/ light 1280px', '/', 'index-light-1280.png'],
      ['/ dark 375px', '/', 'index-dark-375.png'],
      ['/ dark 1280px', '/', 'index-dark-1280.png'],
      ['/404.html light 375px', NOT_FOUND_ADDRESS, '404.html-light-375.png'],
      ['/404.html light 1280px', NOT_FOUND_ADDRESS, '404.html-light-1280.png'],
      ['/404.html dark 375px', NOT_FOUND_ADDRESS, '404.html-dark-375.png'],
      ['/404.html dark 1280px', NOT_FOUND_ADDRESS, '404.html-dark-1280.png'],
    ]);
    expect(cases[0]).toMatchObject({ theme: 'light', width: 375 });
  });
});

describe('browserCases with views (ADR-0116)', () => {
  const site = {
    ...DIST,
    'dist/posts/index.html': '<html></html>',
    'dist/posts/a-post/index.html': '<html></html>',
    'dist/about/index.html': '<html></html>',
  };
  const urls = (views: string | null) => [
    ...new Set(browserCases(join(gitRepo(site), 'dist'), views).map((c) => c.title.split(' ')[0])),
  ];

  it('keeps only the views a pattern names, by their baseline names, in every theme and width', () => {
    expect(urls('^(?:index|posts|posts-.+)$')).toEqual(['/', '/posts/', '/posts/a-post/']);
    expect(browserCases(join(gitRepo(site), 'dist'), '^about$')).toHaveLength(4);
  });

  it('keeps every view with no pattern', () => {
    expect(urls(null)).toEqual(['/', '/404.html', '/about/', '/posts/', '/posts/a-post/']);
  });
});

describe('screenshotName', () => {
  it.each([
    ['/', 'index-dark-375.png'],
    ['/posts/merkle-trees/', 'posts_merkle-trees-dark-375.png'],
    ['/about', 'about-dark-375.png'],
    ['/posts/h%C3%A9llo/', 'posts_h_C3_A9llo-dark-375.png'],
  ])('names %s as %s', (url, name) => {
    expect(screenshotName(url, 'dark', 375)).toBe(name);
  });
});

describe('maxDiffRatio', () => {
  it('turns visual.pixelDiff, a percentage, into the fraction Playwright reads', () => {
    expect(maxDiffRatio(gitRepo({ 'gates/thresholds.json': THRESHOLDS }))).toBe(0.001);
  });

  it('reads the limit from thresholds.json', () => {
    const data = JSON.parse(THRESHOLDS);
    data.limits['visual.pixelDiff'].value = 0.05;
    expect(maxDiffRatio(gitRepo({ 'gates/thresholds.json': JSON.stringify(data) }))).toBe(0.0005);
  });
});

describe('caseResults', () => {
  it('reads each test with the attachments of its last attempt', () => {
    expect(caseResults(report([['t', 'e2e-webkit', 'expected', [axe()]]]))).toEqual([
      { title: 't', project: 'e2e-webkit', status: 'expected', attachments: [axe()] },
    ]);
  });

  it('reads a test with no results as having no attachments', () => {
    const r: PlaywrightReport = {
      suites: [{ specs: [{ title: 't', tests: [{ projectName: 'p', status: 'skipped' }] }] }],
    };
    expect(caseResults(r)).toEqual([
      { title: 't', project: 'p', status: 'skipped', attachments: [] },
    ]);
  });
});

describe('axeProblems', () => {
  const result = (attachments: CaseResult['attachments']): CaseResult => ({
    title: '/ dark 375px',
    project: 'e2e-firefox',
    status: 'expected',
    attachments,
  });

  it('passes a test whose axe run found no violations with every rule on', () => {
    expect(axeProblems([result([axe()])])).toEqual([]);
  });

  it('fails on violations, naming each rule and how many elements it found', () => {
    const violations = [
      { id: 'image-alt', nodes: [{}, {}] },
      { id: 'color-contrast', nodes: [{}] },
    ];
    expect(axeProblems([result([axe(violations)])])).toEqual([
      'e2e-firefox: "/ dark 375px": axe found image-alt (2), color-contrast (1).',
    ]);
  });

  it('fails a test with no axe results attached', () => {
    expect(axeProblems([result([])])).toEqual([
      'e2e-firefox: "/ dark 375px": no axe results were attached.',
    ]);
  });

  it('fails an axe run limited to some rules or tags, or with rules switched off', () => {
    const limited = [
      axe([], { runOnly: { type: 'tag', values: ['wcag2a'] } }),
      axe([], { rules: { 'color-contrast': { enabled: false } } }),
    ];
    expect(axeProblems([result([limited[0] ?? axe()]), result([limited[1] ?? axe()])])).toEqual([
      'e2e-firefox: "/ dark 375px": axe ran with some rules left out (ADR-0009).',
      'e2e-firefox: "/ dark 375px": axe ran with some rules left out (ADR-0009).',
    ]);
  });

  it('accepts rules switched on, which only adds checks', () => {
    expect(axeProblems([result([axe([], { rules: { region: { enabled: true } } })])])).toEqual([]);
  });

  it('fails axe results that are not readable JSON', () => {
    const bad = {
      name: 'axe-results',
      contentType: 'application/json',
      body: Buffer.from('{').toString('base64'),
    };
    expect(axeProblems([result([bad])])).toEqual([
      'e2e-firefox: "/ dark 375px": the axe results are not JSON.',
    ]);
  });
});

describe('newBaselines', () => {
  it('lists baseline images in the mock build that the repository does not commit', () => {
    const root = gitRepo(
      { 'tests/e2e/visual.spec.ts-snapshots/old.png': 'x' },
      { 'tests/e2e/visual.spec.ts-snapshots/untracked.png': 'x' },
    );
    const copy = gitRepo({
      'tests/e2e/visual.spec.ts-snapshots/old.png': 'x',
      'tests/e2e/visual.spec.ts-snapshots/untracked.png': 'x',
      'tests/e2e/visual.spec.ts-snapshots/new.png': 'x',
      'tests/e2e/other.txt': 'x',
    });
    expect(newBaselines(root, copy)).toEqual([
      'tests/e2e/visual.spec.ts-snapshots/new.png',
      'tests/e2e/visual.spec.ts-snapshots/untracked.png',
    ]);
  });
});

describe('browserGate, in process', () => {
  type Call = { cwd: string; script: string; args: string[]; env: NodeJS.ProcessEnv };
  const titles = (root: string) => browserCases(join(root, 'dist')).map((c) => c.title);
  const everywhere = (root: string, attachments: object[] = [axe()]) =>
    ENGINES.flatMap((engine) =>
      titles(root).map((t): [string, string, string, object[]] => [
        t,
        `e2e-${engine}`,
        'expected',
        attachments,
      ]),
    );

  function setup(
    files: Files,
    options: {
      rows?: (root: string) => [string, string, string?, object[]?][];
      status?: number;
      writes?: Files;
    } = {},
  ) {
    const root = gitRepo({ 'gates/thresholds.json': THRESHOLDS, ...files });
    // The mock-only build: one page more than dist/, so the gate must read its routes from it.
    const mock = gitRepo({ ...files, 'dist/mock/index.html': '<html></html>' });
    const calls: Call[] = [];
    let output = '';
    const io: BrowserIo = {
      root,
      env: {},
      resultFile: join(root, 'result.json') as string | undefined,
      write: (text: string) => {
        output += text;
      },
      mockBuild: (from: string) => {
        expect(from).toBe(root);
        return mock;
      },
      run: (cwd: string, script: string, args: string[], env: NodeJS.ProcessEnv) => {
        calls.push({ cwd, script, args, env });
        for (const [path, content] of Object.entries(options.writes ?? {})) {
          mkdirSync(dirname(join(cwd, path)), { recursive: true });
          writeFileSync(join(cwd, path), content);
        }
        const json = env.PLAYWRIGHT_JSON_OUTPUT_FILE;
        if (json && options.rows) {
          mkdirSync(dirname(json), { recursive: true });
          writeFileSync(json, JSON.stringify(report(options.rows(root))));
        }
        return options.status ?? 0;
      },
    };
    const result = () => JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    return { root, mock, io, calls, output: () => output, result };
  }

  it('exits 2 and prints the usage for an unknown command', () => {
    const s = setup({});
    expect(browserGate('bdd', s.io)).toBe(2);
    expect(s.output()).toContain('usage: node gates/scripts/browser-gate.ts <a11y|visual>');
  });

  it('G-A11Y: runs the axe spec in the three e2e projects and passes with no violations', () => {
    const s = setup(DIST, { rows: (root) => everywhere(root) });
    expect(browserGate('a11y', s.io)).toBe(0);
    expect(s.calls).toEqual([
      {
        cwd: s.root,
        script: 'node_modules/@playwright/test/cli.js',
        args: [
          'test',
          A11Y_SPEC,
          '--project=e2e-chromium',
          '--project=e2e-firefox',
          '--project=e2e-webkit',
          ...parallelArgs(),
          '--reporter=list,json',
        ],
        env: {
          PLAYWRIGHT_BROWSERS_PATH: join(s.root, BROWSERS_DIR),
          PLAYWRIGHT_JSON_OUTPUT_FILE: join(s.root, 'reports', 'playwright', 'a11y.json'),
          // G-A11Y checks every view, whatever G-VIS selects (ADR-0116).
          [VISUAL_VIEWS]: '',
        },
      },
    ]);
    expect(s.result()).toEqual({
      value:
        '0 axe violations on 2 page(s), light and dark, 375 and 1280 px, in chromium, firefox, webkit',
      metrics: { pages: 2, checks: 24, violations: 0 },
      problems: [],
    });
  });

  it('G-A11Y: fails on violations and on a missing check', () => {
    const s = setup(DIST, {
      rows: (root) => everywhere(root, [axe([{ id: 'image-alt', nodes: [{}] }])]).slice(1),
      status: 1,
    });
    expect(browserGate('a11y', s.io)).toBe(1);
    const problems: string[] = s.result().problems;
    expect(problems).toContain('e2e-chromium: "/ light 1280px": axe found image-alt (1).');
    expect(problems.some((p) => p.startsWith('e2e-chromium: ran 7 test(s), expected 8'))).toBe(
      true,
    );
    expect(s.result().metrics.violations).toBe(23);
    expect(s.result().value).toMatch(/^23 axe violations on 2 page\(s\)/);
  });

  it('G-VIS: compares screenshots on Linux, writing only missing baselines', () => {
    const s = setup(DIST, { rows: () => everywhere(s.mock, []) });
    expect(browserGate('visual', s.io)).toBe(0);
    expect(s.calls[0]?.cwd).toBe(s.mock);
    expect(existsSync(s.mock)).toBe(false);
    expect(s.calls[0]?.env.PLAYWRIGHT_JSON_OUTPUT_FILE).toBe(
      join(s.root, 'reports', 'playwright', 'visual.json'),
    );
    expect(s.calls[0]?.args).toEqual([
      'test',
      VISUAL_SPEC,
      '--project=e2e-chromium',
      '--project=e2e-firefox',
      '--project=e2e-webkit',
      '--update-snapshots=missing',
      ...parallelArgs(),
      '--reporter=list,json',
    ]);
    expect(s.result()).toEqual({
      value:
        '3 page(s) of the mock-only build, light and dark, 375 and 1280 px, in chromium, firefox, webkit match their baselines',
      metrics: { pages: 3, screenshots: 36, newBaselines: 0 },
      problems: [],
    });
  });

  it('G-VIS: compares only the views the decision names, gives the spec the same views, and records them', () => {
    const site = { ...DIST, 'dist/posts/index.html': '<html></html>' };
    const views = '^(?:index|posts|posts-.+)$';
    const s = setup(site, {
      rows: () =>
        ENGINES.flatMap((engine) =>
          browserCases(join(s.mock, 'dist'), views).map((c): [string, string] => [
            c.title,
            `e2e-${engine}`,
          ]),
        ),
    });
    s.io.visualViews = () => views;
    expect(browserGate('visual', s.io)).toBe(0);
    expect(s.calls[0]?.env[VISUAL_VIEWS]).toBe(views);
    expect(s.result()).toMatchObject({
      metrics: { pages: 2, screenshots: 24 },
      selection: { views },
      problems: [],
    });
    expect(s.result().value).toContain('2 of 4 page(s)');
  });

  it('G-VIS: fails when the spec runs other views than the decision names, or none match', () => {
    const site = { ...DIST, 'dist/posts/index.html': '<html></html>' };
    const s = setup(site, { rows: () => everywhere(s.mock, []) });
    s.io.visualViews = () => '^(?:index|posts|posts-.+)$';
    expect(browserGate('visual', s.io)).toBe(1);
    expect(s.result().problems.join(' ')).toContain('expected');
    const none = setup(site, { rows: () => [] });
    none.io.visualViews = () => '^nothing$';
    expect(browserGate('visual', none.io)).toBe(1);
    expect(none.result().problems.join(' ')).toContain('select no page');
  });

  it('G-VIS: fails on missing baselines, counts them, and copies them into reports/ for committing', () => {
    const dir = 'tests/e2e/visual.spec.ts-snapshots';
    const pngs = [
      `${dir}/index-light-375-e2e-chromium-linux.png`,
      `${dir}/index-dark-375-e2e-webkit-linux.png`,
    ];
    const s = setup(DIST, {
      rows: () => everywhere(s.mock, []),
      writes: { [pngs[0] ?? '']: 'one', [pngs[1] ?? '']: 'two' },
    });
    expect(browserGate('visual', s.io)).toBe(1);
    const listed = [...pngs].sort().join(', ');
    expect(s.result().problems).toEqual([
      `2 baseline(s) didn't exist. Playwright wrote them; download ${NEW_BASELINES_DIR}/ from this run's report and commit them: ${listed}`,
    ]);
    expect(s.result().metrics.newBaselines).toBe(2);
    expect(s.result().value).toMatch(/2 baseline\(s\) missing$/);
    expect(readFileSync(join(s.root, NEW_BASELINES_DIR, pngs[1] ?? ''), 'utf8')).toBe('two');
    expect(readFileSync(join(s.root, pngs[0] ?? ''), 'utf8')).toBe('one');
  });

  it('G-VIS: says when screenshots do not match', () => {
    const s = setup(DIST, {
      rows: () =>
        everywhere(s.mock, []).map(([t, p], i): [string, string, string, object[]] => [
          t,
          p,
          i === 0 ? 'unexpected' : 'expected',
          [],
        ]),
      status: 1,
    });
    expect(browserGate('visual', s.io)).toBe(1);
    expect(s.result().value).toMatch(/don't all match their baselines$/);
    expect(s.result().problems).toEqual(['e2e-chromium: "/ light 375px" failed.']);
  });

  it('fails, with the reason, when dist/ is missing, and writes no result when asked for none', () => {
    const s = setup({});
    s.io.resultFile = undefined;
    expect(browserGate('a11y', s.io)).toBe(1);
    expect(s.output()).toMatch(/a11y: FAIL\. could not run\.\n {2}- dist\/ is missing/);
    expect(existsSync(join(s.root, 'result.json'))).toBe(false);
  });

  it('G-VIS: fails, with the reason, when the mock-only build fails', () => {
    const s = setup(DIST);
    s.io.mockBuild = () => {
      throw new Error('The mock-only build failed (exit code 1)');
    };
    expect(browserGate('visual', s.io)).toBe(1);
    expect(s.result().problems).toEqual(['The mock-only build failed (exit code 1)']);
  });

  it('fails when Playwright writes no report', () => {
    const s = setup(DIST, { status: 1 });
    expect(browserGate('a11y', s.io)).toBe(1);
    expect(s.result().problems).toEqual(['Playwright wrote no JSON report (exit code 1).']);
  });
});
