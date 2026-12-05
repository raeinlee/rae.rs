import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOT_FOUND_ADDRESS } from '../scripts/browser-gate.ts';
import {
  FIT_CONFIG,
  FIT_SPEC,
  fitCases,
  fitGate,
  fitProblems,
  type Measurement,
} from '../scripts/fit.ts';
import { BROWSERS_DIR, ENGINES, parallelArgs } from '../scripts/playwright-gate.ts';

const ROOT = join(import.meta.dirname, '..', '..');

function siteWith(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'gate-fit-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const DIST = { 'dist/index.html': '', 'dist/404.html': '', 'dist/a.css': '' };

const fine: Measurement = { scrollWidth: 375, clientWidth: 375, texts: 4, spills: [] };
const attach = (m: unknown) => [
  {
    name: 'fit-results',
    contentType: 'application/json',
    body: Buffer.from(JSON.stringify(m)).toString('base64'),
  },
];

describe('fitCases', () => {
  it('checks every page at 375 and 1280 px, the not-found page at an unknown address', () => {
    const cases = fitCases(join(siteWith(DIST), 'dist'));
    expect(cases.map((c) => c.title)).toEqual([
      '/ 375px',
      '/ 1280px',
      '/404.html 375px',
      '/404.html 1280px',
    ]);
    expect(cases[2]).toEqual({ title: '/404.html 375px', address: NOT_FOUND_ADDRESS, width: 375 });
    expect(cases[0]?.address).toBe('/');
  });
});

describe('fitProblems', () => {
  const at = { title: '/ 375px', project: 'e2e-webkit', status: 'expected' };
  it('passes a page that fits and whose text stays in its boxes', () => {
    expect(fitProblems([{ ...at, attachments: attach(fine) }])).toEqual([]);
  });

  it('fails a page that scrolls sideways, and text that spills, naming the box', () => {
    const m = {
      ...fine,
      scrollWidth: 412,
      spills: [{ text: 'abc', box: 'nav.site', by: 37 }],
    };
    expect(fitProblems([{ ...at, attachments: attach(m) }])).toEqual([
      'e2e-webkit: "/ 375px": the page is 412 px wide in a 375 px window, so it scrolls sideways.',
      'e2e-webkit: "/ 375px": text "abc" spills 37 px out of nav.site.',
    ]);
  });

  it('fails a test that measured nothing, or attached nothing readable', () => {
    const none = { ...fine, texts: 0 };
    const results = [
      { ...at, attachments: attach(none) },
      { ...at, attachments: [] },
      { ...at, attachments: [{ name: 'fit-results', contentType: 'x', body: '!' }] },
      { ...at, attachments: attach({ texts: 'many' }) },
      { ...at, attachments: [{ name: 'fit-results', contentType: 'x' }] },
    ];
    expect(fitProblems(results)).toEqual([
      'e2e-webkit: "/ 375px": no text was measured.',
      'e2e-webkit: "/ 375px": no fit results were attached.',
      'e2e-webkit: "/ 375px": the fit results are not readable.',
      'e2e-webkit: "/ 375px": the fit results are not readable.',
      'e2e-webkit: "/ 375px": the fit results are not readable.',
    ]);
  });
});

describe('fitGate, in process', () => {
  function setup(status: number, measure: (title: string) => unknown, skip = 0) {
    const root = siteWith(DIST);
    let output = '';
    const calls: { cwd: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
    const io = {
      root,
      resultFile: join(root, 'result.json') as string | undefined,
      write: (text: string) => {
        output += text;
      },
      run: (cwd: string, _script: string, args: string[], env: NodeJS.ProcessEnv) => {
        calls.push({ cwd, args, env });
        const specs = ENGINES.flatMap((engine) =>
          fitCases(join(root, 'dist'))
            .slice(skip)
            .map((c) => ({
              title: c.title,
              tests: [
                {
                  projectName: `e2e-${engine}`,
                  status: 'expected',
                  results: [{ attachments: attach(measure(c.title)) }],
                },
              ],
            })),
        );
        const json = String(env.PLAYWRIGHT_JSON_OUTPUT_FILE);
        if (status !== 9) {
          mkdirSync(dirname(json), { recursive: true });
          writeFileSync(json, JSON.stringify({ suites: [{ specs }] }));
        }
        return status;
      },
    };
    const result = () => JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    return { root, io, calls, output: () => output, result };
  }

  it('runs the fit spec with its config in the three engines and passes when everything fits', () => {
    const s = setup(0, () => fine);
    expect(fitGate(s.io)).toBe(0);
    expect(s.calls).toEqual([
      {
        cwd: s.root,
        args: [
          'test',
          FIT_SPEC,
          ...ENGINES.map((e) => `--project=e2e-${e}`),
          `--config=${FIT_CONFIG}`,
          ...parallelArgs(),
          '--reporter=list,json',
        ],
        env: {
          PLAYWRIGHT_BROWSERS_PATH: join(s.root, BROWSERS_DIR),
          PLAYWRIGHT_JSON_OUTPUT_FILE: join(s.root, 'reports', 'playwright', 'fit.json'),
        },
      },
    ]);
    expect(s.result()).toEqual({
      value: '0 overflow(s) on 2 page(s), 375 and 1280 px, in chromium, firefox, webkit',
      metrics: { pages: 2, checks: 12, overflows: 0 },
      problems: [],
    });
  });

  it('fails on overflow and on a missing check, and counts the overflows', () => {
    const wide = { ...fine, scrollWidth: 500 };
    const s = setup(1, (t) => (t === '/ 375px' ? wide : fine), 1);
    expect(fitGate(s.io)).toBe(1);
    const problems: string[] = s.result().problems;
    expect(problems.some((p) => p.startsWith('e2e-chromium: ran 3 test(s), expected 4'))).toBe(
      true,
    );
    expect(s.output()).toMatch(/^\nfit: FAIL\. 0 overflow/);
    const s2 = setup(1, (t) => (t === '/404.html 375px' ? wide : fine));
    expect(fitGate(s2.io)).toBe(1);
    expect(s2.result().metrics.overflows).toBe(3);
  });

  it('fails when Playwright writes no report, or dist/ is missing, and can skip the result file', () => {
    const s = setup(9, () => fine);
    s.io.resultFile = undefined;
    expect(fitGate(s.io)).toBe(1);
    expect(s.output()).toContain('Playwright wrote no JSON report (exit code 9).');
    const empty = setup(0, () => fine);
    empty.io.root = mkdtempSync(join(tmpdir(), 'gate-fit-'));
    empty.io.resultFile = join(empty.io.root, 'r.json');
    expect(fitGate(empty.io)).toBe(1);
    expect(readFileSync(empty.io.resultFile, 'utf8')).toMatch(/dist\/ is missing/);
  });
});

describe('fit.ts, run directly', () => {
  for (const withResult of [true, false]) {
    it(`fails with no site to check (${withResult ? 'with' : 'without'} a result file)`, () => {
      const cwd = mkdtempSync(join(tmpdir(), 'gate-cli-'));
      const result = join(cwd, 'result.json');
      const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/fit.ts')], {
        cwd,
        env: { ...process.env, GATE_RESULT: withResult ? result : '' },
        encoding: 'utf8',
      });
      expect(out.status).toBe(1);
      expect(out.stdout).toContain('fit: FAIL. could not run.');
    });
  }
});
