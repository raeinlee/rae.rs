import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRoutes, pageRoutes } from '../scripts/routes.ts';

/** A dist/ folder holding these files. */
function dist(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'dist-'));
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(
      join(root, file),
      file.endsWith('.html') ? '<!doctype html><title>x</title>' : 'x',
    );
  }
  return root;
}

/** Every route shape in R-CNT-02, as Astro's static build writes it. */
const SITE = [
  'index.html',
  'posts/index.html',
  'posts/merkle-trees-for-humans/index.html',
  'posts/merkle-trees-for-humans.md',
  'work/index.html',
  'work/a-studio/index.html',
  'about/index.html',
  'chain/index.html',
  'chain.json',
  'verify/index.html',
  'key/index.html',
  'search/index.html',
  '404.html',
  'rss.xml',
  'sitemap-index.xml',
  'sitemap-0.xml',
  'robots.txt',
  '_astro/index.B1x2y3.css',
  '_astro/hero.C4d5e6.js',
  '_headers',
];

describe('findRoutes', () => {
  it('finds every route shape in R-CNT-02', () => {
    expect(findRoutes(dist(SITE))).toEqual([
      { url: '/', file: 'index.html', kind: 'page' },
      { url: '/404.html', file: '404.html', kind: 'not-found' },
      { url: '/_astro/hero.C4d5e6.js', file: '_astro/hero.C4d5e6.js', kind: 'file' },
      { url: '/_astro/index.B1x2y3.css', file: '_astro/index.B1x2y3.css', kind: 'file' },
      { url: '/about/', file: 'about/index.html', kind: 'page' },
      { url: '/chain.json', file: 'chain.json', kind: 'file' },
      { url: '/chain/', file: 'chain/index.html', kind: 'page' },
      { url: '/key/', file: 'key/index.html', kind: 'page' },
      { url: '/posts/', file: 'posts/index.html', kind: 'page' },
      {
        url: '/posts/merkle-trees-for-humans.md',
        file: 'posts/merkle-trees-for-humans.md',
        kind: 'file',
      },
      {
        url: '/posts/merkle-trees-for-humans/',
        file: 'posts/merkle-trees-for-humans/index.html',
        kind: 'page',
      },
      { url: '/robots.txt', file: 'robots.txt', kind: 'file' },
      { url: '/rss.xml', file: 'rss.xml', kind: 'file' },
      { url: '/search/', file: 'search/index.html', kind: 'page' },
      { url: '/sitemap-0.xml', file: 'sitemap-0.xml', kind: 'file' },
      { url: '/sitemap-index.xml', file: 'sitemap-index.xml', kind: 'file' },
      { url: '/verify/', file: 'verify/index.html', kind: 'page' },
      { url: '/work/', file: 'work/index.html', kind: 'page' },
      { url: '/work/a-studio/', file: 'work/a-studio/index.html', kind: 'page' },
    ]);
  });

  it('serves a page written as name.html at /name, as Cloudflare does', () => {
    expect(findRoutes(dist(['about.html', 'notes/today.html']))).toEqual([
      { url: '/about', file: 'about.html', kind: 'page' },
      { url: '/notes/today', file: 'notes/today.html', kind: 'page' },
    ]);
  });

  it('treats only the top-level 404.html as the not-found page', () => {
    expect(findRoutes(dist(['404.html', 'posts/404.html', 'posts/404/index.html']))).toEqual([
      { url: '/404.html', file: '404.html', kind: 'not-found' },
      { url: '/posts/404', file: 'posts/404.html', kind: 'page' },
      { url: '/posts/404/', file: 'posts/404/index.html', kind: 'page' },
    ]);
  });

  it('leaves out Cloudflare’s _headers and _redirects, which are settings, not pages', () => {
    expect(findRoutes(dist(['_headers', '_redirects', 'index.html']))).toEqual([
      { url: '/', file: 'index.html', kind: 'page' },
    ]);
  });

  it('keeps hidden files and folders, which are served too', () => {
    expect(findRoutes(dist(['index.html', '.well-known/security.txt']))).toEqual([
      { url: '/', file: 'index.html', kind: 'page' },
      { url: '/.well-known/security.txt', file: '.well-known/security.txt', kind: 'file' },
    ]);
  });

  it('percent-encodes names that are not plain ASCII', () => {
    expect(findRoutes(dist(['posts/héllo wörld/index.html']))).toEqual([
      {
        url: '/posts/h%C3%A9llo%20w%C3%B6rld/',
        file: 'posts/héllo wörld/index.html',
        kind: 'page',
      },
    ]);
  });

  it('matches .html in any letter case', () => {
    expect(findRoutes(dist(['INDEX.HTML']))).toEqual([
      { url: '/', file: 'INDEX.HTML', kind: 'page' },
    ]);
  });

  it('skips links, so a link out of dist/ is never served as a route', () => {
    const root = dist(['index.html']);
    symlinkSync(tmpdir(), join(root, 'outside'));
    expect(findRoutes(root).map((r) => r.url)).toEqual(['/']);
  });

  it('fails when dist/ is missing, so a gate cannot pass by finding nothing', () => {
    expect(() => findRoutes(join(tmpdir(), 'no-such-dist-for-gates'))).toThrow(
      /dist\/ is missing.*pnpm build/,
    );
  });

  it('fails when dist/ holds no page', () => {
    expect(() => findRoutes(dist(['robots.txt']))).toThrow(/no page/);
  });
});

describe('pageRoutes', () => {
  it('keeps the pages and the not-found page, and drops other files', () => {
    expect(pageRoutes(dist(['index.html', '404.html', 'chain.json'])).map((r) => r.url)).toEqual([
      '/',
      '/404.html',
    ]);
  });
});
