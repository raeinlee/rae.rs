// Published Markdown is served as plain text, so a browser shows its exact bytes instead of
// downloading or rendering them (R-CRY-09, ADR-0135). An address with no document keeps the
// not-found page's own type, or a browser would show that page's source (R-CNT-02, ADR-0141).
// dist/_headers is what Cloudflare and the local test host (wrangler dev) both read.

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeadersFile } from '../../../gates/scripts/headers.ts';
import { finishDocuments, withDocumentTypes } from '../../../src/lib/page/document-types.ts';

const PUBLIC_HEADERS = readFileSync('public/_headers', 'utf8');

/** What finishDocuments leaves in _headers for a built site that holds these files. */
function finished(files: string[]): string {
  const dist = mkdtempSync(join(tmpdir(), 'document-types-'));
  writeFileSync(join(dist, '_headers'), PUBLIC_HEADERS);
  for (const file of files) {
    mkdirSync(join(dist, file, '..'), { recursive: true });
    writeFileSync(join(dist, file), 'x');
  }
  finishDocuments(dist);
  return readFileSync(join(dist, '_headers'), 'utf8');
}

describe('the built headers', () => {
  const text = finished(['posts/a.md', 'work/b-2.md', 'posts/a/index.html', 'site.json']);
  const { rules, problems } = parseHeadersFile(text);
  const typeOf = (path: string) => headersFor(rules, path).get('content-type');

  it('sends Markdown documents as UTF-8 plain text, with every other header', () => {
    expect(problems).toEqual([]);
    for (const path of ['/posts/a.md', '/work/b-2.md']) {
      expect(typeOf(path)).toBe('text/plain; charset=utf-8');
      const { size } = headersFor(rules, path);
      expect(size).toBe(headersFor(rules, '/').size + 1);
    }
  });

  it('leaves every other type to the host', () => {
    for (const path of ['/', '/posts/a/', '/site.json', '/chain/0.json', '/rss.xml']) {
      expect(typeOf(path)).toBeUndefined();
    }
  });

  it('leaves the type of a missing document to the host, with every other header', () => {
    for (const path of ['/posts/b.md', '/work/a.md', '/a.md', '/posts/a.md/', '/posts/a.md.md']) {
      expect(headersFor(rules, path)).toEqual(headersFor(rules, '/'));
    }
  });
});

describe('withDocumentTypes', () => {
  it('adds one rule for each document, in one order whatever order they come in', () => {
    const expected =
      '/*\n  A: 1\n' +
      '\n/posts/a.md\n  Content-Type: text/plain; charset=utf-8\n' +
      '\n/work/b.md\n  Content-Type: text/plain; charset=utf-8\n';
    expect(withDocumentTypes('/*\n  A: 1\n', ['posts/a.md', 'work/b.md'])).toBe(expected);
    expect(withDocumentTypes('/*\n  A: 1\n', ['work/b.md', 'posts/a.md'])).toBe(expected);
  });

  it('changes nothing without documents', () => {
    expect(withDocumentTypes(PUBLIC_HEADERS, [])).toBe(PUBLIC_HEADERS);
  });

  it('stops at the most rules the host reads, because it would skip the rest in silence', () => {
    const documents = (count: number) => Array.from({ length: count }, (_, i) => `posts/${i}.md`);
    const { rules } = parseHeadersFile(withDocumentTypes('/*\n  A: 1\n', documents(99)));
    expect(rules).toHaveLength(100);
    expect(() => withDocumentTypes('/*\n  A: 1\n', documents(100))).toThrow(
      '_headers would have 101 rules, and Cloudflare reads 100',
    );
  });
});
