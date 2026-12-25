import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { linksGate, reasonOf, siteOrigin } from '../scripts/links.ts';

const page = (body: string, head = '') =>
  `<!DOCTYPE html><html lang="en"><head><title>x</title>${head}</head><body><main>${body}</main></body></html>`;

/** A repository root whose dist/ holds these files. */
function project(dist: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-link-'));
  for (const [path, content] of Object.entries(dist)) {
    mkdirSync(dirname(join(root, 'dist', path)), { recursive: true });
    writeFileSync(join(root, 'dist', path), content);
  }
  return root;
}

async function run(root: string, mode: string) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = await linksGate(mode, { root, resultFile, write: (t) => out.push(t) });
  const result = code === 2 ? null : JSON.parse(readFileSync(resultFile, 'utf8'));
  return { code, out: out.join(''), result };
}

describe('siteOrigin', () => {
  it("reads the site's own origin from the home page's canonical link", () => {
    const root = project({
      'index.html': page('', '<link rel="canonical" href="https://example.org/">'),
    });
    expect(siteOrigin(join(root, 'dist'))).toBe('https://example.org');
  });

  it('is null when the canonical link has no address, or one that is not a full address', () => {
    for (const link of ['<link rel="canonical">', '<link rel="canonical" href="/about/">'])
      expect(siteOrigin(join(project({ 'index.html': page('', link) }), 'dist'))).toBeNull();
  });

  it('is null without a canonical link, or without a home page', () => {
    expect(siteOrigin(join(project({ 'index.html': page('') }), 'dist'))).toBeNull();
    expect(siteOrigin(join(project({ '404.html': page('') }), 'dist'))).toBeNull();
  });
});

describe('reasonOf', () => {
  it("gives linkinator's first error message, or the HTTP status", () => {
    expect(reasonOf({ status: 0, failureDetails: [new Error('ECONNREFUSED')] })).toBe(
      'ECONNREFUSED',
    );
    expect(
      reasonOf({ status: 200, failureDetails: [{ message: 'Fragment missing' } as never] }),
    ).toBe('Fragment missing');
    expect(reasonOf({ status: 500, failureDetails: [{ status: 500 } as never] })).toBe('HTTP 500');
    expect(reasonOf({})).toBe('no response');
  });
});

describe('linksGate internal', () => {
  it('passes when every internal link, image and fragment resolves', async () => {
    const root = project({
      'index.html': page(
        '<a href="/about/">a</a><a href="/about">b</a><a href="/about/#me">c</a><a href="#top">d</a><img src="/i.png" alt="i"><a href="https://example.com/x">e</a>',
      ),
      'about/index.html': page('<h2 id="me">me</h2><a href="../">up</a>'),
      'i.png': 'png',
      '404.html': page('<a href="/">home</a>'),
    });
    const { code, out, result } = await run(root, 'internal');
    expect(code).toBe(0);
    expect(out).toContain('links (internal): PASS.');
    expect(result.broken).toEqual([]);
    // Each address is checked once, whatever its fragment or how many pages link to it:
    // /about/ (with #me), /about, /i.png, and / (from ../ and from the 404 page).
    expect(result.metrics.checked).toBe(4);
  });

  it('fails a link to a missing page, a missing image and a missing fragment, on any page', async () => {
    const root = project({
      'index.html': page('<a href="/gone/">a</a>'),
      'about/index.html': page('<img src="/missing.png" alt="m"><a href="/#nope">n</a>'),
      '404.html': page(''),
    });
    const { code, result } = await run(root, 'internal');
    expect(code).toBe(1);
    expect(result.broken).toEqual([
      {
        url: '/#nope',
        status: 200,
        from: '/about/',
        reason: "Fragment identifier '#nope' not found on page",
      },
      { url: '/gone/', status: 404, from: '/', reason: 'HTTP 404' },
      { url: '/missing.png', status: 404, from: '/about/', reason: 'HTTP 404' },
    ]);
    expect(result.problems).toContain('/ links to /gone/: HTTP 404.');
  });

  it("checks links to the site's own domain against dist/", async () => {
    const canonical = '<link rel="canonical" href="https://example.org/">';
    const root = project({
      'index.html': page(
        '<a href="https://example.org/about/">a</a><a href="https://example.org/gone/">g</a>',
        canonical,
      ),
      'about/index.html': page(''),
    });
    const { code, result } = await run(root, 'internal');
    expect(code).toBe(1);
    expect(result.broken.map((b: { url: string }) => b.url)).toEqual(['/gone/']);
  });

  it('fails when dist/ is missing', async () => {
    const { code, result } = await run(project({}), 'internal');
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });
});

describe('linksGate external', () => {
  let server: Server;
  let base = '';

  beforeAll(async () => {
    server = createServer((req, res) => {
      res.statusCode = req.url === '/ok' ? 200 : 404;
      res.end('x');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('reports only external links, and fails on a broken one', async () => {
    const root = project({
      'index.html': page(
        `<a href="${base}/ok">ok</a><a href="${base}/dead">dead</a><a href="/gone/">g</a>`,
      ),
    });
    const { code, result } = await run(root, 'external');
    expect(code).toBe(1);
    expect(result.broken).toEqual([
      { url: `${base}/dead`, status: 404, from: '/', reason: 'HTTP 404' },
    ]);
    expect(result.metrics.checked).toBe(2);
  });
});

describe('linksGate usage', () => {
  it('needs a mode', async () => {
    const { code, out } = await run(project({ 'index.html': page('') }), 'everything');
    expect(code).toBe(2);
    expect(out).toContain('usage: node gates/scripts/links.ts <internal|external>');
  });
});
