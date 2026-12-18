// The step every build runs after Astro, for linked images (whitepaper §4.8, R-NFR-06, ADR-0106).
// public/_headers can't know the owner's image hosts, so the build completes the CSP's img-src in
// dist/_headers from the two lists: the same commit and the same site.json give the same header.
// A build outside production also serves the same-origin placeholder its mock content may use.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isProduction } from '../content/collections.ts';
import { imageHosts } from '../content/site.ts';
import { PLACEHOLDER_PATH, PLACEHOLDER_SVG, withImgSrc } from './hosts.ts';

/** Completes img-src in `dist`/_headers, and writes the placeholder outside production. */
export function finishImages(
  dist: string,
  env: Record<string, string | undefined>,
  cwd: string,
): void {
  const headers = join(dist, '_headers');
  writeFileSync(headers, withImgSrc(readFileSync(headers, 'utf8'), imageHosts(env, cwd)));
  if (!isProduction(env)) writeFileSync(join(dist, PLACEHOLDER_PATH), PLACEHOLDER_SVG);
}
