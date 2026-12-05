// The one-time refresh of G-VIS's baselines (ADR-0066). Owner-controlled (whitepaper §6.3).
//
// G-VIS moved to a mock-only build, so every baseline made from the owner's copy went stale at
// once. Label rules keep a gate-change PR away from baselines and a snapshot-update PR away from
// gates, so the owner allowed one exception: the gate-change PR that brings ADR-0066 may replace
// G-VIS's baselines, without the snapshot-update label or per-file reasons. It ends by itself.
// The exception holds only while the PR's base lacks ADR-0066, so once that PR merges, no later
// PR can use it. labels.ts and snapshots.ts both ask refreshAllowed().

import { execFileSync } from 'node:child_process';

export const REFRESH_ADR = 'docs/adr/0066-g-vis-mock-build-and-g-fit.md';
export const REFRESH_LABEL = 'gate-change';
/** G-VIS's baseline folder: the only paths the refresh may change. */
export const BASELINES = 'tests/e2e/visual.spec.ts-snapshots/';

/** Whether git finds the object; false when the base or the file is missing. */
function exists(root: string, object: string): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', object], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** True for a gate-change PR whose base commit exists and doesn't hold ADR-0066 yet. */
export function refreshAllowed(root: string, base: string | null, labels: string[]): boolean {
  if (base === null || !labels.includes(REFRESH_LABEL)) return false;
  return exists(root, `${base}^{commit}`) && !exists(root, `${base}:${REFRESH_ADR}`);
}
