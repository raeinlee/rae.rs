import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  gzipBytes,
  importsOf,
  jsBudgetGate,
  pageJs,
  pageTypeOf,
  parseBudgetConfig,
  resolveScript,
  routeMatches,
  SIZE_LIMIT_CONFIG,
  scriptsOf,
  skippedTypes,
} from '../scripts/js-budget.ts';
import { readThresholds } from '../scripts/thresholds.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const THRESHOLDS = readThresholds(ROOT);
const REAL_CONFIG = readFileSync(join(ROOT, SIZE_LIMIT_CONFIG), 'utf8');

/** A folder holding these files. */
function folder(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'js-budget-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** Text that gzip can't shrink much: a fixed xorshift sequence. */
function noise(length: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let seed = 2463534242;
  let out = '';
  for (let i = 0; i < length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    out += alphabet[(seed >>> 0) % 64];
  }
  return out;
}

const page = (head: string, body = '<main><h1>x</h1></main>') =>
  `<!doctype html><html lang="en"><head><title>x</title>${head}</head><body>${body}</body></html>`;

describe('scriptsOf', () => {
  it('finds external scripts, classic and module', () => {
    const html = page(
      '<script src="/a.js"></script><script type="module" src="/_astro/b.js"></script>',
    );
    expect(scriptsOf(html)).toEqual({ urls: ['/a.js', '/_astro/b.js'], inline: [] });
  });

  it('finds inline scripts, with their exact text', () => {
    const html = page('<script>let a = 1;</script><script type="module">import "/c.js";</script>');
    expect(scriptsOf(html)).toEqual({ urls: [], inline: ['let a = 1;', 'import "/c.js";'] });
  });

  it('skips scripts that hold data, not code', () => {
    const html = page(
      [
        '<script type="application/ld+json">{"@type":"Person"}</script>',
        '<script type="importmap">{"imports":{}}</script>',
        '<script type="speculationrules">{}</script>',
        '<script type="application/json" id="d">{}</script>',
      ].join(''),
    );
    expect(scriptsOf(html)).toEqual({ urls: [], inline: [] });
  });

  it('counts scripts of an unknown type, which a browser could still be told to run', () => {
    const html = page('<script type="text/x-template">hello()</script>');
    expect(scriptsOf(html).inline).toEqual(['hello()']);
  });

  it('finds module preloads, script preloads and Astro island URLs', () => {
    const html = page(
      [
        '<link rel="modulepreload" href="/_astro/m.js">',
        '<link rel="preload" as="script" href="/_astro/p.js">',
        '<link rel="preload" as="style" href="/_astro/s.css">',
        '<link rel="stylesheet" href="/_astro/s.css">',
      ].join(''),
      '<main><astro-island component-url="/_astro/Hero.js" renderer-url="/_astro/client.js" before-hydration-url="/_astro/bh.js"></astro-island></main>',
    );
    expect(scriptsOf(html).urls).toEqual([
      '/_astro/m.js',
      '/_astro/p.js',
      '/_astro/Hero.js',
      '/_astro/client.js',
      '/_astro/bh.js',
    ]);
  });

  it('counts event handler attributes and javascript: links as inline code', () => {
    const html = page(
      '',
      '<main><button onclick="go(1)">x</button><a href="javascript:void go()">y</a></main>',
    );
    expect(scriptsOf(html).inline).toEqual(['go(1)', 'void go()']);
  });

  it('ignores scripts inside comments, and markup inside scripts and styles', () => {
    const html = page(
      '<!-- <script src="/old.js"></script> --><style>a::after{content:"<script src=/css.js>"}</style>',
      '<main><script>const s = "<script src=/fake.js>";</script></main>',
    );
    expect(scriptsOf(html)).toEqual({
      urls: [],
      inline: ['const s = "<script src=/fake.js>";'],
    });
  });

  it('reads tags and attributes in any letter case and quoting', () => {
    const html = page(
      "<SCRIPT TYPE='module' SRC='/a.js'></SCRIPT><script src=/b.js defer></script><script\nsrc=\"/c.js?v=1&amp;w=2\"></script>",
    );
    expect(scriptsOf(html).urls).toEqual(['/a.js', '/b.js', '/c.js?v=1&w=2']);
  });

  it('keeps the first of two attributes with the same name, as browsers do', () => {
    expect(scriptsOf(page('<script src="/a.js" src="/b.js"></script>')).urls).toEqual(['/a.js']);
  });

  it('reads past odd markup: a stray quote, and a character reference out of range', () => {
    const html = page('<script "x" src="/a.js?q=&#x110000;&#65;"></script><script src="/b.js">');
    expect(scriptsOf(html).urls).toEqual(['/a.js?q=&#x110000;A', '/b.js']);
  });

  it('reads an unclosed script to the end of the file', () => {
    expect(scriptsOf('<script>let a').inline).toEqual(['let a']);
  });

  it('skips empty inline scripts and a > inside a quoted attribute', () => {
    const html = page('<script></script><script data-x="a>b" src="/q.js"></script>');
    expect(scriptsOf(html)).toEqual({ urls: ['/q.js'], inline: [] });
  });
});

describe('importsOf', () => {
  it('finds static imports, re-exports and dynamic imports in minified code', () => {
    const js =
      'import{a as b}from"/_astro/c.js";import"./d.js";export*from"./e.js";const f=()=>import("./g.js");const q="import(\\"./not.js\\")";';
    expect(importsOf(js)).toEqual(['/_astro/c.js', './d.js', './e.js', './g.js']);
  });
});

describe('resolveScript', () => {
  const dist = folder({ '_astro/a.js': 'x', 'posts/b.js': 'x', 'c d.js': 'x' });

  it('resolves absolute and relative addresses to files in dist/', () => {
    expect(resolveScript(dist, '/', '/_astro/a.js')).toEqual({ file: '_astro/a.js' });
    expect(resolveScript(dist, '/posts/x/', '../b.js')).toEqual({ file: 'posts/b.js' });
    expect(resolveScript(dist, '/_astro/z.js', './a.js?v=2#h')).toEqual({ file: '_astro/a.js' });
    expect(resolveScript(dist, '/', '/c%20d.js')).toEqual({ file: 'c d.js' });
  });

  it('reports a script that is missing from dist/', () => {
    expect(resolveScript(dist, '/', '/_astro/gone.js')).toEqual({
      problem: 'loads /_astro/gone.js, which is not in dist/.',
    });
  });

  it('reports a script from another origin, or one written as a data: URL', () => {
    expect(resolveScript(dist, '/', 'https://cdn.example/x.js')).toEqual({
      problem:
        'loads https://cdn.example/x.js from another origin. Scripts must come from this site (R-NFR-06).',
    });
    expect(resolveScript(dist, '/', '//cdn.example/x.js')).toEqual({
      problem:
        'loads //cdn.example/x.js from another origin. Scripts must come from this site (R-NFR-06).',
    });
    expect(resolveScript(dist, '/', 'data:text/javascript,go()')).toEqual({
      problem: 'loads a data: URL script, which G-JS cannot measure.',
    });
  });

  it('reports an import it cannot resolve, such as a bare package name', () => {
    expect(resolveScript(dist, '/_astro/a.js', 'lodash')).toEqual({
      problem: 'imports "lodash", which is not an address in dist/.',
    });
  });
});

describe('pageJs', () => {
  it('follows imports from every script to every module it loads, once each', () => {
    const dist = folder({
      'index.html': page('<script type="module" src="/_astro/a.js"></script><script>go()</script>'),
      '_astro/a.js': 'import"./b.js";import("./c.js");',
      '_astro/b.js': 'import"./a.js";export const b=1;',
      '_astro/c.js': 'import"./b.js";',
      '_astro/unused.js': 'x',
    });
    expect(pageJs(dist, { url: '/', file: 'index.html', kind: 'page' })).toEqual({
      files: ['_astro/a.js', '_astro/b.js', '_astro/c.js'],
      inline: ['go()'],
      problems: [],
    });
  });

  it('follows imports inside inline module scripts', () => {
    const dist = folder({
      'x/index.html': page('<script type="module">import "../_astro/a.js";</script>'),
      '_astro/a.js': '1',
    });
    expect(pageJs(dist, { url: '/x/', file: 'x/index.html', kind: 'page' }).files).toEqual([
      '_astro/a.js',
    ]);
  });

  it('lists every script it cannot measure', () => {
    const dist = folder({
      'index.html': page('<script src="https://cdn.example/x.js"></script>'),
    });
    expect(pageJs(dist, { url: '/', file: 'index.html', kind: 'page' }).problems).toEqual([
      'loads https://cdn.example/x.js from another origin. Scripts must come from this site (R-NFR-06).',
    ]);
  });
});

describe('parseBudgetConfig', () => {
  it('reads gates/size-limit.json, whose limits are all in thresholds.json', () => {
    const config = parseBudgetConfig(REAL_CONFIG, THRESHOLDS);
    expect(config.pages.map((p) => p.type)).toEqual([
      'home',
      'posts',
      'work',
      'about',
      'chain',
      'verify',
      'key',
      'search',
      '404',
    ]);
    expect(config.pages[0]?.limits).toEqual(['js.home', 'js.heroIsland']);
    expect(config.otherPages.limits).toEqual(['js.static']);
  });

  it('rejects a limit thresholds.json does not have', () => {
    const text = REAL_CONFIG.replace('"js.verify"', '"js.verifyy"');
    expect(() => parseBudgetConfig(text, THRESHOLDS)).toThrow(
      /there is no limit named "js.verifyy"/,
    );
  });

  it('rejects unknown keys, bad routes and empty lists', () => {
    const bad = JSON.stringify({
      pages: [
        { type: 'a', routes: ['no-slash'], limits: ['js.static'] },
        { type: 'b', routes: [], limits: [] },
        { type: 'c', routes: ['/c/'], limits: ['js.static'], extra: 1 },
      ],
      otherPages: { limits: ['js.static'] },
      more: true,
    });
    expect(() => parseBudgetConfig(bad, THRESHOLDS)).toThrow(
      [
        `${SIZE_LIMIT_CONFIG}:`,
        '  - the file has an unknown key "more".',
        '  - page type "a": route "no-slash" must start with "/".',
        '  - page type "b": "routes" must be a non-empty list of text.',
        '  - page type "b": "limits" must be a non-empty list of text.',
        '  - page type "c" has an unknown key "extra".',
      ].join('\n'),
    );
  });

  it('rejects a file, page types or an alsoCount of the wrong shape, naming each', () => {
    expect(() => parseBudgetConfig('[]', THRESHOLDS)).toThrow(/must hold a JSON object/);
    const otherPages = { limits: ['js.static'] };
    const parse = (pages: unknown) => () =>
      parseBudgetConfig(JSON.stringify({ pages, otherPages }), THRESHOLDS);
    expect(parse('all')).toThrow(/"pages" must be a list of page types/);
    for (const entry of ['home', {}, { type: '' }])
      expect(parse([entry])).toThrow(/every page type needs an object with a "type" name/);
    expect(
      parse([{ type: 'a', routes: ['/a/'], limits: ['js.static'], alsoCount: 'x.js' }]),
    ).toThrow(/page type "a": "alsoCount" must be a list of text/);
  });

  it('rejects a file that is not JSON, or has no otherPages', () => {
    expect(() => parseBudgetConfig('{', THRESHOLDS)).toThrow(/is not valid JSON/);
    expect(() => parseBudgetConfig('{"pages":[]}', THRESHOLDS)).toThrow(
      /"otherPages" must be an object with "limits"/,
    );
  });
});

describe('page types', () => {
  const config = parseBudgetConfig(REAL_CONFIG, THRESHOLDS);

  it('matches * to exactly one path segment', () => {
    expect(routeMatches('/posts/*/', '/posts/a-post/')).toBe(true);
    expect(routeMatches('/posts/*/', '/posts/')).toBe(false);
    expect(routeMatches('/posts/*/', '/posts/a/b/')).toBe(false);
    expect(routeMatches('/posts/*/', '/posts/a.md')).toBe(false);
    expect(routeMatches('/', '/')).toBe(true);
    expect(routeMatches('/', '/x/')).toBe(false);
  });

  it('gives each R-NFR-02 page its budget, and every other page the static one', () => {
    const typeOf = (url: string) => pageTypeOf(config, url).type;
    expect(typeOf('/')).toBe('home');
    expect(typeOf('/posts/')).toBe('posts');
    expect(typeOf('/posts/merkle/')).toBe('posts');
    expect(typeOf('/work/a-studio/')).toBe('work');
    expect(typeOf('/about/')).toBe('about');
    expect(typeOf('/404.html')).toBe('404');
    expect(typeOf('/colophon/')).toBe('other pages');
    expect(pageTypeOf(config, '/colophon/').limits).toEqual(['js.static']);
    expect(pageTypeOf(config, '/about/').alsoCount).toEqual(['**/*bitmask*']);
  });

  it('names the page types with no page in dist/ yet', () => {
    expect(skippedTypes(config, ['/', '/404.html'])).toEqual([
      'posts (/posts/, /posts/*/)',
      'work (/work/, /work/*/)',
      'about (/about/)',
      'chain (/chain/)',
      'verify (/verify/)',
      'key (/key/)',
      'search (/search/)',
    ]);
  });
});

describe('gzipBytes', () => {
  it('sums each file gzipped at level 9, as size-limit measures it', async () => {
    const dir = folder({ 'a.js': noise(5000), 'b.js': 'let x = 1;\n'.repeat(200) });
    const expected =
      gzipSync(noise(5000), { level: 9 }).length +
      gzipSync('let x = 1;\n'.repeat(200), { level: 9 }).length;
    expect(await gzipBytes([join(dir, 'a.js'), join(dir, 'b.js')])).toBe(expected);
  });

  it('measures nothing as 0 bytes', async () => {
    expect(await gzipBytes([])).toBe(0);
  });
});

describe('jsBudgetGate', () => {
  /** A repository root with the real gate settings and this dist/. */
  function project(dist: Record<string, string>): string {
    const files: Record<string, string> = {};
    for (const [path, content] of Object.entries(dist)) files[`dist/${path}`] = content;
    const root = folder(files);
    mkdirSync(join(root, 'gates'), { recursive: true });
    copyFileSync(join(ROOT, 'gates/thresholds.json'), join(root, 'gates/thresholds.json'));
    copyFileSync(join(ROOT, SIZE_LIMIT_CONFIG), join(root, SIZE_LIMIT_CONFIG));
    return root;
  }

  async function run(root: string) {
    const out: string[] = [];
    const resultFile = join(root, 'result.json');
    const code = await jsBudgetGate({ root, resultFile, write: (t) => out.push(t) });
    return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  }

  it('passes pages within budget and lists the page types it skipped', async () => {
    const root = project({
      'index.html': page('<script type="module" src="/_astro/hero.js"></script>'),
      '_astro/hero.js': 'console.log(1);',
      '404.html': page(''),
    });
    const { code, out, result } = await run(root);
    expect(code).toBe(0);
    expect(out).toContain('js: PASS.');
    expect(result.problems).toEqual([]);
    expect(result.skippedRoutes).toContain('verify (/verify/)');
    expect(result).not.toHaveProperty('skipped');
    expect(result.metrics.pages).toBe(2);
    expect(result.pages).toEqual([
      {
        url: '/',
        type: 'home',
        bytes: gzipSync('console.log(1);', { level: 9 }).length,
        limits: { 'js.home': 12, 'js.heroIsland': 12 },
        files: ['_astro/hero.js'],
        inlineScripts: 0,
      },
      {
        url: '/404.html',
        type: '404',
        bytes: 0,
        limits: { 'js.notFound': 10 },
        files: [],
        inlineScripts: 0,
      },
    ]);
  });

  it('fails a page over its budget, naming the page, the size and the limit', async () => {
    const root = project({
      'index.html': page('<script type="module" src="/_astro/big.js"></script>'),
      '_astro/big.js': `export const s = "${noise(30_000)}";`,
      '404.html': page(''),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toHaveLength(2);
    expect(result.problems[0]).toMatch(
      /^\/ \(home\): \d+\.\d\d kB of gzipped JavaScript, over js\.home \(12 kB\)\.$/,
    );
    expect(result.problems[1]).toMatch(/over js\.heroIsland \(12 kB\)\.$/);
  });

  it('fails any JavaScript at all on a static page, inline code included', async () => {
    const root = project({
      'index.html': page(''),
      'posts/a/index.html': page('', '<main><button onclick="x()">y</button></main>'),
      'colophon/index.html': page('<script>1</script>'),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      expect.stringMatching(/^\/colophon\/ \(other pages\): .* over js\.static \(0 kB\)\.$/),
      expect.stringMatching(/^\/posts\/a\/ \(posts\): .* over js\.static \(0 kB\)\.$/),
    ]);
  });

  it('counts the files a page type lists under alsoCount', async () => {
    const root = project({
      'index.html': page(''),
      'about/index.html': page(''),
      'globe-bitmask.bin': noise(20_000),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      expect.stringMatching(/^\/about\/ \(about\): .* over js\.about \(14 kB\)\.$/),
    ]);
  });

  it('fails when a script cannot be measured', async () => {
    const root = project({ 'index.html': page('<script src="/missing.js"></script>') });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual(['/ (home): loads /missing.js, which is not in dist/.']);
  });

  it('fails when dist/ is missing', async () => {
    const root = project({});
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });
});
