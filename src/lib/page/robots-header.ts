// The engineering preview's X-Robots-Tag (whitepaper §4.6.1, R-CNT-10, R-NFR-05). A preview build
// holds mock content, so every response tells crawlers not to index it. Production must be
// indexed, and the private preview is never deployed: their headers stay as public/_headers has
// them. The header joins the rule every path already matches, so the 404 page carries it too.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildMode } from '../content/collections.ts';

const EVERY_PATH = '/*';
const NOINDEX = '  X-Robots-Tag: noindex';

/** A _headers file whose rule for every path also sets X-Robots-Tag. Fails without that rule. */
export function withNoindex(headers: string): string {
  const lines = headers.split('\n');
  const rule = lines.indexOf(EVERY_PATH);
  if (rule === -1) {
    throw new Error(`_headers has no rule for every path (${EVERY_PATH}) to add X-Robots-Tag to`);
  }
  return lines.toSpliced(rule + 1, 0, NOINDEX).join('\n');
}

/** The step every build runs after Astro: in preview mode, adds the header to `dist`/_headers. */
export function finishRobots(dist: string, env: Record<string, string | undefined>): void {
  if (buildMode(env) !== 'preview') return;
  const file = join(dist, '_headers');
  writeFileSync(file, withNoindex(readFileSync(file, 'utf8')));
}
