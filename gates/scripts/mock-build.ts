// The mock-only build G-VIS screenshots and G-FIT measures (ADR-0066). Owner-controlled
// (whitepaper §2.3, §6.1).
//
// A clean copy of the source (as G-REPRO makes one) gets a plain preview build. A preview build
// reads only the mock tree, src/content/_mock/, whatever CONTENT_ROOT says (§4.6.1, ADR-0109), so
// the owner's words never reach the screenshots. Nothing under src/ changes, and dist/ in the
// repository, which the other gates check, is left alone. The copy's own dist/ is the mock build.

import { BUILD_TIMEOUT_MS, buildIn, cleanCopy, removeCopies } from './repro.ts';

export type Build = (dir: string, timeoutMs: number, env: NodeJS.ProcessEnv) => string | null;

/** Builds the site from mock content only, in a new clean copy. Returns the copy's folder. */
export function mockOnlyBuild(root: string, build: Build = buildIn): string {
  const dir = cleanCopy(root, 'g-vis');
  const failed = build(dir, BUILD_TIMEOUT_MS, { SITE_ENV: 'preview' });
  if (failed !== null) {
    removeCopies([dir]);
    throw new Error(`The mock-only build ${failed}`);
  }
  return dir;
}
