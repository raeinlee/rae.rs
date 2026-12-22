// The engineering preview's X-Robots-Tag (whitepaper §4.6.1, R-CNT-10, R-NFR-05): the build adds it
// to dist/_headers in preview mode only.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeadersFile } from '../../../gates/scripts/headers.ts';
import { finishRobots, withNoindex } from '../../../src/lib/page/robots-header.ts';

const PUBLIC_HEADERS = readFileSync('public/_headers', 'utf8');

/** What finishRobots leaves in _headers for a build with this environment. */
function finished(env: Record<string, string | undefined>): string {
  const dist = mkdtempSync(join(tmpdir(), 'robots-header-'));
  writeFileSync(join(dist, '_headers'), PUBLIC_HEADERS);
  finishRobots(dist, env);
  return readFileSync(join(dist, '_headers'), 'utf8');
}

describe('withNoindex', () => {
  it('adds the header to the rule for every path, and changes nothing else', () => {
    expect(withNoindex('# note\n/a\n  A: 1\n/*\n  B: 2\n')).toBe(
      '# note\n/a\n  A: 1\n/*\n  X-Robots-Tag: noindex\n  B: 2\n',
    );
  });

  it('fails when no rule covers every path', () => {
    for (const headers of ['', '/a/*\n  A: 1\n', '/*.html\n  A: 1\n', '  /*\n']) {
      expect(() => withNoindex(headers)).toThrow('_headers has no rule for every path (/*)');
    }
  });
});

describe('finishRobots', () => {
  it.each([{}, { SITE_ENV: '' }, { SITE_ENV: 'preview' }])(
    'tells crawlers not to index any path of a preview build (%o)',
    (env) => {
      const { rules, problems } = parseHeadersFile(finished(env));
      expect(problems).toEqual([]);
      const before = parseHeadersFile(PUBLIC_HEADERS).rules;
      for (const path of ['/', '/posts/a/', '/feed.xml', '/no-such-page/']) {
        const headers = headersFor(rules, path);
        expect(headers.get('x-robots-tag')).toBe('noindex');
        headers.delete('x-robots-tag');
        expect(headers).toEqual(headersFor(before, path));
      }
    },
  );

  it.each(['production', 'private'])('leaves the headers of a %s build as they are', (mode) => {
    expect(finished({ SITE_ENV: mode })).toBe(PUBLIC_HEADERS);
  });

  it('refuses an unknown mode', () => {
    expect(() => finished({ SITE_ENV: 'prod' })).toThrow('SITE_ENV must be');
  });
});
