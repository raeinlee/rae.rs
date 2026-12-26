// How the private preview answers a request (R-PUB-04, §4.6.1): a file of the build under the base
// path, for the expected host only; the build's not-found page for anything else under the base
// path; and an empty 404 for everything outside it, which never says whether a page exists.

import { describe, expect, it } from 'vitest';
import { answer, contentType } from '../../../src/lib/preview/route.ts';

const BASE = `/${'b'.repeat(43)}/`;
const HOST = '127.0.0.1:4398';
const SITE = { base: BASE, host: HOST };
const FILES = new Set(['index.html', '404.html', 'posts/a/index.html', 'rss.xml', 'a b/c.css']);
const isFile = (path: string) => FILES.has(path);

const get = (url: string | undefined, host: string | undefined = HOST, method = 'GET') =>
  answer({ method, url, host }, SITE, isFile);

const OUTSIDE = { status: 404, file: undefined };
const NOT_FOUND = { status: 404, file: '404.html' };

describe('under the base path, for the expected host', () => {
  it('answers a file, or its folder index', () => {
    expect(get(BASE)).toEqual({ status: 200, file: 'index.html' });
    expect(get(`${BASE}posts/a/`)).toEqual({ status: 200, file: 'posts/a/index.html' });
    expect(get(`${BASE}rss.xml`)).toEqual({ status: 200, file: 'rss.xml' });
    expect(get(`${BASE}a%20b/c.css`)).toEqual({ status: 200, file: 'a b/c.css' });
  });

  it('ignores the query and the fragment', () => {
    expect(get(`${BASE}?x=1`)).toEqual({ status: 200, file: 'index.html' });
    expect(get(`${BASE}posts/a/?x=/../`)).toEqual({ status: 200, file: 'posts/a/index.html' });
    expect(get(`${BASE}rss.xml#top`)).toEqual({ status: 200, file: 'rss.xml' });
  });

  it('answers HEAD as GET', () => {
    expect(get(`${BASE}rss.xml`, HOST, 'HEAD')).toEqual({ status: 200, file: 'rss.xml' });
  });

  it("answers the build's not-found page with 404 for a page the build lacks", () => {
    expect(get(`${BASE}posts/b/`)).toEqual(NOT_FOUND);
    expect(get(`${BASE}posts/a`)).toEqual(NOT_FOUND);
    expect(get(`${BASE}posts/a/index.htm`)).toEqual(NOT_FOUND);
  });

  it('never answers the not-found page with 200 at its own address, as production does', () => {
    expect(get(`${BASE}404.html`)).toEqual(NOT_FOUND);
  });

  it('answers 404 with nothing when the build has no not-found page', () => {
    expect(answer({ method: 'GET', url: `${BASE}x`, host: HOST }, SITE, () => false)).toEqual(
      OUTSIDE,
    );
  });

  it('never answers a dot or empty segment, even when the build would have that file', () => {
    const always = () => true;
    for (const path of ['./index.html', 'posts/./a/', 'posts//a/', '../x', 'a/..', '/x']) {
      const request = { method: 'GET', url: `${BASE}${path}`, host: HOST };
      expect(answer(request, SITE, always), path).toEqual(NOT_FOUND);
    }
  });

  it('never leaves the build: dot segments, backslashes, NUL and bad escapes are not found', () => {
    for (const path of [
      '../index.html',
      'posts/../index.html',
      'posts/%2e%2e/index.html',
      '%2E%2E/x',
      './index.html',
      'posts/./a/index.html',
      '/index.html',
      'posts//a/index.html',
      '..%2findex.html',
      '..%5cindex.html',
      'posts\\a',
      'rss.xml%00',
      '%E0%A4%A',
      '%',
    ]) {
      expect(get(`${BASE}${path}`), path).toEqual(NOT_FOUND);
    }
  });
});

describe('outside the base path, or for another host: an empty 404', () => {
  it('for any path that does not start with the whole base path', () => {
    for (const url of [
      '/',
      '/index.html',
      '/posts/a/',
      '/404.html',
      BASE.slice(0, -1),
      `${BASE.slice(0, -2)}c/`,
      `/x${BASE}`,
      BASE.toUpperCase(),
      `http://${HOST}${BASE}`,
      '*',
      '',
      undefined,
    ]) {
      expect(get(url), String(url)).toEqual(OUTSIDE);
    }
  });

  it('for any Host header but the expected one, even under the base path', () => {
    for (const host of [
      undefined,
      '',
      'localhost:4398',
      '127.0.0.1',
      '127.0.0.1:4399',
      '[::1]:4398',
      'example.com',
      `${HOST}.example.com`,
      ` ${HOST}`,
      HOST.toUpperCase().replace('127', '0x7f'),
    ]) {
      const request = { method: 'GET', url: `${BASE}rss.xml`, host };
      expect(answer(request, SITE, isFile), String(host)).toEqual(OUTSIDE);
    }
  });

  it('for any method but GET and HEAD', () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'get', '']) {
      expect(get(`${BASE}rss.xml`, HOST, method), method).toEqual(OUTSIDE);
    }
    expect(answer({ method: undefined, url: BASE, host: HOST }, SITE, isFile)).toEqual(OUTSIDE);
  });
});

describe('content types', () => {
  it('names the type of each kind of file the build writes', () => {
    expect(contentType('a/index.html')).toBe('text/html; charset=utf-8');
    expect(contentType('_astro/x.css')).toBe('text/css; charset=utf-8');
    expect(contentType('x.js')).toBe('text/javascript; charset=utf-8');
    expect(contentType('rss.xml')).toBe('application/xml; charset=utf-8');
    expect(contentType('robots.txt')).toBe('text/plain; charset=utf-8');
    expect(contentType('x.json')).toBe('application/json; charset=utf-8');
    expect(contentType('posts/a.md')).toBe('text/plain; charset=utf-8');
    expect(contentType('mock-image.svg')).toBe('image/svg+xml');
    expect(contentType('fonts/a.woff2')).toBe('font/woff2');
    expect(contentType('a.png')).toBe('image/png');
    expect(contentType('a.ico')).toBe('image/x-icon');
  });

  it('falls back to bytes for anything else', () => {
    expect(contentType('_headers')).toBe('application/octet-stream');
    expect(contentType('a.HTML.bak')).toBe('application/octet-stream');
    expect(contentType('html')).toBe('application/octet-stream');
    expect(contentType('.css')).toBe('application/octet-stream');
    expect(contentType('a/.html')).toBe('application/octet-stream');
    expect(contentType('a.constructor')).toBe('application/octet-stream');
    expect(contentType('a.toString')).toBe('application/octet-stream');
  });
});
