// Steps for features/site/engineering-preview.feature (R-CNT-10, R-NFR-05, §4.6.1). The preview is
// the served site. The production build is made in a clean copy (site-build.ts), and its _headers
// is read the way Cloudflare reads it, with G-HEADERS's own reader.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { headersFor, parseHeadersFile } from '../../../gates/scripts/headers.ts';
import { findRoutes } from '../../../gates/scripts/routes.ts';
import { Then, UNKNOWN_ADDRESS } from './fixtures.ts';
import { served } from './security-headers.steps.ts';
import { copyDir } from './site-build.ts';

const ROBOTS = 'x-robots-tag';

Then('every response tells crawlers not to index it', () => {
  expect(served.size).toBeGreaterThan(1);
  const indexable = [...served].filter(([, headers]) => headers[ROBOTS] !== 'noindex');
  expect(indexable.map(([url]) => url)).toEqual([]);
});

Then('no address of the built site tells crawlers not to index it', () => {
  const dist = join(copyDir(), 'dist');
  const { rules, problems } = parseHeadersFile(readFileSync(join(dist, '_headers'), 'utf8'));
  expect(problems).toEqual([]);
  const urls = [...findRoutes(dist).map((route) => route.url), UNKNOWN_ADDRESS];
  expect(urls.length).toBeGreaterThan(1);
  expect(urls.filter((url) => headersFor(rules, url).has(ROBOTS))).toEqual([]);
});
