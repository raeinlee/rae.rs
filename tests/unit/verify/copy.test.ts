// The strings a build requires for /verify/ (R-CRY-12, R-CNT-10): exactly those a site.yml holds, so
// none the page shows can be missing from a production build.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { VERIFY_STRINGS } from '../../../src/lib/verify/copy.ts';

const leaves = (value: unknown, path: string): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, item]) => leaves(item, `${path}.${key}`))
    : [path];

it.each(['src/content/_mock/site.yml', 'tests/fixtures/sample-site/site.yml'])(
  'requires every string under `verify` in %s, and no other',
  (file) => {
    const { verify } = parse(readFileSync(file, 'utf8')) as { verify: unknown };
    expect(leaves(verify, 'verify').sort()).toEqual([...VERIFY_STRINGS].sort());
  },
);
