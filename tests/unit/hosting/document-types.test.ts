// Published Markdown is served as plain text, so a browser shows its exact bytes instead of
// downloading or rendering them (R-CRY-09, ADR-0135). public/_headers is what Cloudflare and the
// local test host (wrangler dev) both read.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { headersFor, parseHeadersFile } from '../../../gates/scripts/headers.ts';

const { rules } = parseHeadersFile(readFileSync('public/_headers', 'utf8'));
const typeOf = (path: string) => headersFor(rules, path).get('content-type');

it('sends Markdown documents as UTF-8 plain text, with every other header', () => {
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
