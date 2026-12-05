// The mock-only build G-VIS screenshots (ADR-0066). Owner-controlled (whitepaper §2.3, §6.1).
//
// A clean copy of the source (as G-REPRO makes one) is built with CONTENT_ROOT pointing at a
// folder that holds only a copy of src/content/_mock/. With no site.yml and no real entries
// there, ADR-0033's fallback takes every copy group and every collection from mock content, so
// the owner's words never reach the screenshots. Nothing under src/ changes, and dist/ in the
// repository, which the other gates check, is left alone. The copy's own dist/ is the mock build.

import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { MOCK_DIR } from './mock.ts';
import { BUILD_TIMEOUT_MS, buildIn, cleanCopy, removeCopies } from './repro.ts';

/** The content folder of the mock-only build, inside the copy. */
export const MOCK_ONLY_ROOT = 'mock-only-content';

export type Build = (dir: string, timeoutMs: number, env: NodeJS.ProcessEnv) => string | null;

/** Builds the site from mock content only, in a new clean copy. Returns the copy's folder. */
export function mockOnlyBuild(root: string, build: Build = buildIn): string {
  const dir = cleanCopy(root, 'g-vis');
  cpSync(join(root, MOCK_DIR), join(dir, MOCK_ONLY_ROOT, '_mock'), { recursive: true });
  const failed = build(dir, BUILD_TIMEOUT_MS, {
    CONTENT_ROOT: MOCK_ONLY_ROOT,
    SITE_ENV: 'preview',
  });
  if (failed !== null) {
    removeCopies([dir]);
    throw new Error(`The mock-only build ${failed}`);
  }
  return dir;
}
