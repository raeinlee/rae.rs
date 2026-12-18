// Outside the base path, and for any other host, the private preview answers the same empty 404,
// whatever the path, so an answer never says whether a page exists (R-PUB-04). Under the base
// path, an answer never names a file outside the build. The number of cases comes from
// gates/thresholds.json.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { answer } from '../../../src/lib/preview/route.ts';

const BASE = `/${'k'.repeat(43)}/`;
const HOST = '127.0.0.1:4398';
const SITE = { base: BASE, host: HOST };
const OUTSIDE = { status: 404, file: undefined };

describe('the private preview, for any request', () => {
  it('answers an empty 404 to any path outside the base path, whether or not a file exists', () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (url, exists) => {
        fc.pre(!url.startsWith(BASE));
        expect(answer({ method: 'GET', url, host: HOST }, SITE, () => exists)).toEqual(OUTSIDE);
      }),
    );
  });

  it('answers an empty 404 to any host but the expected one, whether or not a file exists', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.boolean(), (rest, host, exists) => {
        fc.pre(host !== HOST);
        const url = `${BASE}${rest}`;
        expect(answer({ method: 'GET', url, host }, SITE, () => exists)).toEqual(OUTSIDE);
      }),
    );
  });

  it('under the base path, only ever asks for and answers paths inside the build', () => {
    const segment = fc.oneof(
      fc.constantFrom('..', '.', '', '%2e%2e', '%2E.', '%5c..'),
      fc.string(),
    );
    fc.assert(
      fc.property(fc.array(segment, { maxLength: 6 }), (segments) => {
        const asked: string[] = [];
        const result = answer(
          { method: 'GET', url: `${BASE}${segments.join('/')}`, host: HOST },
          SITE,
          (path) => {
            asked.push(path);
            return true;
          },
        );
        for (const path of [...asked, result.file ?? '']) {
          expect(path.split('/')).not.toContain('..');
          expect(path.startsWith('/')).toBe(false);
          expect(path).not.toContain('\\');
          expect(path).not.toContain('\0');
        }
      }),
    );
  });
});
