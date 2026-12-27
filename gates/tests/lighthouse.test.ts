import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  judgeLighthouse,
  LHCI_DIR,
  type Lhr,
  LIGHTHOUSE_CONFIG,
  lhciEnv,
  lighthouseGate,
  lighthouseTargets,
  median,
  RUNS,
} from '../scripts/lighthouse.ts';
import type { Route } from '../scripts/routes.ts';
import { readThresholds } from '../scripts/thresholds.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const THRESHOLDS = readThresholds(ROOT);

const page = (url: string): Route => ({ url, file: `${url.slice(1)}index.html`, kind: 'page' });
const NOT_FOUND: Route = { url: '/404.html', file: '404.html', kind: 'not-found' };

interface Measured {
  performance?: number;
  lcp?: number;
  tbt?: number;
  cls?: number;
  seo?: number;
}

/** A Lighthouse result for a path, with good numbers unless told otherwise. */
function lhr(path: string, m: Measured = {}, extra: Partial<Lhr> = {}): Lhr {
  return {
    requestedUrl: `http://localhost:4123${path}`,
    lighthouseVersion: '13.6.0',
    configSettings: {
      formFactor: 'mobile',
      screenEmulation: { mobile: true },
      throttlingMethod: 'simulate',
    },
    categories: {
      performance: { score: m.performance ?? 1 },
      seo: { score: m.seo ?? 1 },
    },
    audits: {
      'largest-contentful-paint': { numericValue: m.lcp ?? 600 },
      'total-blocking-time': { numericValue: m.tbt ?? 10 },
      'cumulative-layout-shift': { numericValue: m.cls ?? 0 },
    },
    ...extra,
  };
}

const three = (path: string, m: Measured = {}) => [lhr(path, m), lhr(path, m), lhr(path, m)];
const HOME = { name: 'home', url: '/' };

describe('the settings in gates/lighthouserc.json', () => {
  it('collect 3 runs per page, on the mobile profile with simulated throttling', () => {
    const rc = JSON.parse(readFileSync(join(ROOT, LIGHTHOUSE_CONFIG), 'utf8'));
    expect(rc.ci.collect.numberOfRuns).toBe(RUNS);
    expect(RUNS).toBe(3);
    expect(rc.ci.collect.settings).toMatchObject({
      onlyCategories: ['performance', 'seo'],
      formFactor: 'mobile',
      throttlingMethod: 'simulate',
    });
  });
});

describe('lighthouseTargets', () => {
  it('measures /, the first post, /work/, /about/, /chain/, /verify/ and the not-found page (§6.1)', () => {
    const routes = [
      page('/'),
      page('/about/'),
      page('/chain/'),
      page('/posts/'),
      page('/posts/b-post/'),
      page('/posts/a-post/'),
      page('/verify/'),
      page('/work/'),
      NOT_FOUND,
    ];
    expect(lighthouseTargets(routes)).toEqual({
      targets: [
        { name: 'home', url: '/' },
        { name: 'post', url: '/posts/a-post/' },
        { name: 'work', url: '/work/' },
        { name: 'about', url: '/about/' },
        { name: 'chain', url: '/chain/' },
        { name: 'verify', url: '/verify/' },
        { name: '404', url: '/404.html' },
      ],
      skipped: [],
    });
  });

  it('names the pages it skips because they are not built yet', () => {
    expect(lighthouseTargets([page('/'), NOT_FOUND])).toEqual({
      targets: [HOME, { name: '404', url: '/404.html' }],
      skipped: [
        'post (/posts/<slug>/)',
        'work (/work/)',
        'about (/about/)',
        'chain (/chain/)',
        'verify (/verify/)',
      ],
    });
  });
});

describe('median', () => {
  it('takes the middle value, or the mean of the middle two', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([600, 2900, 610])).toBe(610);
    expect(median([1, 4])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe('judgeLighthouse', () => {
  it('passes pages whose medians meet every limit, reporting them', () => {
    const lhrs = [...three('/', { tbt: 12 }), ...three('/404.html')];
    lhrs[0] = lhr('/', { lcp: 5000, performance: 0.5 });
    const result = judgeLighthouse(lhrs, [HOME, { name: '404', url: '/404.html' }], THRESHOLDS);
    expect(result.problems).toEqual([]);
    expect(result.pages[0]).toEqual({
      name: 'home',
      url: '/',
      runs: 3,
      performance: 100,
      lcp: 600,
      tbt: 12,
      cls: 0,
      seo: 100,
    });
  });

  it('fails each median that misses its limit, naming page, value and limit', () => {
    const lhrs = three('/', { performance: 0.9, lcp: 2899.4, tbt: 51, cls: 0.02, seo: 0.92 });
    expect(judgeLighthouse(lhrs, [HOME], THRESHOLDS).problems).toEqual([
      'home (/): performance 90, under lighthouse.performance (95).',
      'home (/): LCP 2899 ms, over lighthouse.lcp (1500 ms).',
      'home (/): TBT 51 ms, over lighthouse.tbt (50 ms).',
      'home (/): CLS 0.02, over lighthouse.cls (0.01).',
      'home (/): SEO 92, under lighthouse.seo (100).',
    ]);
  });

  it('fails a page that did not run exactly 3 times', () => {
    const result = judgeLighthouse(three('/').slice(0, 2), [HOME], THRESHOLDS);
    expect(result.problems).toEqual(['home (/): Lighthouse ran 2 time(s), expected 3.']);
  });

  it('fails runs that were not on the mobile profile or used other throttling', () => {
    const desktop = lhr(
      '/',
      {},
      {
        configSettings: {
          formFactor: 'desktop',
          screenEmulation: { mobile: false },
          throttlingMethod: 'devtools',
        },
      },
    );
    const result = judgeLighthouse([desktop, lhr('/'), lhr('/')], [HOME], THRESHOLDS);
    expect(result.problems).toEqual([
      'home (/): a run was not on the mobile profile.',
      'home (/): a run used "devtools" throttling, not "simulate".',
    ]);
  });

  it('fails a run Lighthouse could not complete, and a metric it could not measure', () => {
    const broken = lhr('/', {}, { runtimeError: { code: 'NO_FCP', message: 'No paint.' } });
    const blank = lhr('/');
    blank.audits = {};
    const result = judgeLighthouse([broken, blank, lhr('/')], [HOME], THRESHOLDS);
    expect(result.problems).toEqual([
      'home (/): Lighthouse could not finish a run (NO_FCP: No paint.).',
      'home (/): LCP could not be measured.',
      'home (/): TBT could not be measured.',
      'home (/): CLS could not be measured.',
    ]);
  });

  it('fails runs without an address, settings or scores: none of them is a measurement', () => {
    const bare = { lighthouseVersion: '13.6.0' } as Lhr;
    expect(judgeLighthouse([bare], [HOME], THRESHOLDS).problems).toEqual([
      `home (/): Lighthouse ran 0 time(s), expected ${RUNS}.`,
      'Lighthouse measured (no address), which G-LH did not ask for.',
    ]);
    const at = { ...bare, requestedUrl: 'http://localhost:4123/' };
    const { problems } = judgeLighthouse([at, at, at], [HOME], THRESHOLDS);
    expect(problems).toContain('home (/): a run was not on the mobile profile.');
    expect(problems).toContain('home (/): performance could not be measured.');
    expect(problems).toContain('home (/): SEO could not be measured.');
  });

  it('fails results for a page it did not ask for', () => {
    const result = judgeLighthouse([...three('/'), lhr('/other/')], [HOME], THRESHOLDS);
    expect(result.problems).toEqual(['Lighthouse measured /other/, which G-LH did not ask for.']);
  });
});

describe('lhciEnv', () => {
  it('removes every variable Lighthouse CI reads as an option or test hook', () => {
    const env = lhciEnv({
      PATH: '/bin',
      LHCI_COLLECT__NUMBER_OF_RUNS: '1',
      LHCITEST_MOCK_LHR: '{}',
      lhci_build_context__x: 'y',
    });
    expect(env).toEqual({ PATH: '/bin' });
  });
});

describe('lighthouseGate', () => {
  /** A repository root with the real gate settings and this dist/. */
  function project(pages: string[]): string {
    const root = mkdtempSync(join(tmpdir(), 'lighthouse-'));
    for (const file of pages) {
      mkdirSync(dirname(join(root, 'dist', file)), { recursive: true });
      writeFileSync(join(root, 'dist', file), '<!doctype html><title>x</title>');
    }
    for (const file of ['gates/thresholds.json', LIGHTHOUSE_CONFIG]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), readFileSync(join(ROOT, file)));
    }
    return root;
  }

  async function run(root: string, results: (urls: string[]) => Lhr[], exitCode = 0) {
    const out: string[] = [];
    const calls: { args: string[]; env: NodeJS.ProcessEnv }[] = [];
    const resultFile = join(root, 'result.json');
    const code = await lighthouseGate({
      root,
      env: { PATH: '/bin', LHCI_COLLECT__NUMBER_OF_RUNS: '1' },
      resultFile,
      write: (t) => out.push(t),
      chromePath: () => '/fake/chrome',
      collect: (cwd, args, env) => {
        calls.push({ args, env });
        const urls = args.filter((a) => a.startsWith('--url=')).map((a) => a.slice(6));
        mkdirSync(join(cwd, LHCI_DIR), { recursive: true });
        results(urls).forEach((r, i) => {
          writeFileSync(join(cwd, LHCI_DIR, `lhr-${i}.json`), JSON.stringify(r));
        });
        return exitCode;
      },
    });
    const result = JSON.parse(readFileSync(resultFile, 'utf8'));
    return { code, out: out.join(''), calls, result };
  }

  it('runs Lighthouse CI on the built pages with its settings, and passes good results', async () => {
    const root = project(['index.html', '404.html', 'about/index.html']);
    const { code, out, calls, result } = await run(root, (urls) => urls.flatMap((u) => three(u)));
    expect(code).toBe(0);
    expect(calls).toEqual([
      {
        args: [
          'collect',
          `--config=${LIGHTHOUSE_CONFIG}`,
          '--staticDistDir=dist',
          '--chromePath=/fake/chrome',
          '--url=/',
          '--url=/about/',
          '--url=/404.html',
        ],
        env: { PATH: '/bin' },
      },
    ]);
    expect(out).toContain('lighthouse: PASS.');
    expect(result.problems).toEqual([]);
    expect(result.skippedRoutes).toEqual([
      'post (/posts/<slug>/)',
      'work (/work/)',
      'chain (/chain/)',
      'verify (/verify/)',
    ]);
    expect(result).not.toHaveProperty('skipped');
    expect(result.metrics).toMatchObject({
      pages: 3,
      'home.performance': 100,
      'about.tbt': 10,
      '404.lcp': 600,
    });
    expect(result.value).toBe(
      'home: performance 100, LCP 600 ms, TBT 10 ms, CLS 0, SEO 100; about: performance 100, LCP 600 ms, TBT 10 ms, CLS 0, SEO 100; 404: performance 100, LCP 600 ms, TBT 10 ms, CLS 0, SEO 100; skipped: post, work, chain, verify',
    );
    expect(existsSync(join(root, 'reports', 'lighthouse', 'lhr-0.json'))).toBe(true);
  });

  it('fails a page over its limits', async () => {
    const root = project(['index.html', '404.html']);
    const { code, result } = await run(root, (urls) =>
      urls.flatMap((u) => three(u, u === '/' ? { lcp: 2900 } : {})),
    );
    expect(code).toBe(1);
    expect(result.problems).toEqual(['home (/): LCP 2900 ms, over lighthouse.lcp (1500 ms).']);
  });

  it('fails /about/ over its limits, as it does every page it measures', async () => {
    const root = project(['index.html', '404.html', 'about/index.html']);
    const { code, result } = await run(root, (urls) =>
      urls.flatMap((u) => three(u, u === '/about/' ? { tbt: 51 } : {})),
    );
    expect(code).toBe(1);
    expect(result.problems).toEqual(['about (/about/): TBT 51 ms, over lighthouse.tbt (50 ms).']);
  });

  it('ignores results left over from an earlier run', async () => {
    const root = project(['index.html', '404.html']);
    mkdirSync(join(root, LHCI_DIR), { recursive: true });
    writeFileSync(join(root, LHCI_DIR, 'lhr-old.json'), JSON.stringify(lhr('/', { lcp: 9999 })));
    const { code } = await run(root, (urls) => urls.flatMap((u) => three(u)));
    expect(code).toBe(0);
  });

  it('fails when Lighthouse CI exits with an error', async () => {
    const root = project(['index.html', '404.html']);
    const { code, result } = await run(root, () => [], 1);
    expect(code).toBe(1);
    expect(result.problems).toContain('Lighthouse CI exited with code 1.');
    expect(result.problems).toContain('home (/): Lighthouse ran 0 time(s), expected 3.');
  });

  it('fails when dist/ is missing', async () => {
    const root = project([]);
    const { code, result } = await run(root, () => []);
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });
});
