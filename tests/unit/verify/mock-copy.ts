// The mock site.yml's `verify` strings, read from the committed file. `loadSite` reads the copy a
// build prepared, which a clean checkout doesn't have, and G-MUT runs these tests without a build.

import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import type { VerifyCopy } from '../../../src/lib/verify/copy.ts';

const site = parse(readFileSync('src/content/_mock/site.yml', 'utf8')) as { verify: VerifyCopy };

export const copy = site.verify;
