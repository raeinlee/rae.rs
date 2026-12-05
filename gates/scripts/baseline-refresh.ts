// The one-time refresh of G-VIS's baselines (ADR-0066). Owner-controlled (whitepaper §6.3).
//
// G-VIS moved to a mock-only build, so every baseline made from the owner's copy went stale at
// once. Label rules keep a gate-change PR away from baselines and a snapshot-update PR away from
// gates, so the owner allowed one exception: the gate-change PR that brings ADR-0066 may replace
// G-VIS's baselines, without the snapshot-update label or per-file reasons. It ends by itself.
// The exception holds only for the change that brings ADR-0066: its base lacks the ADR and the
// checked-out commit has it. Once that PR merges, the base has it, so no later PR can use it. It
// doesn't ask for the label, because G-SELF's runs see no labels (selftest.ts) and its control
// run of G-VIS must pass. labels.ts and snapshots.ts both ask refreshAllowed().

import { execFileSync } from 'node:child_process';

export const REFRESH_ADR = 'docs/adr/0066-g-vis-mock-build-and-g-fit.md';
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

/** True when the base commit exists without ADR-0066 and the checked-out commit has it. */
export function refreshAllowed(root: string, base: string | null): boolean {
  if (base === null || !exists(root, `${base}^{commit}`)) return false;
  return !exists(root, `${base}:${REFRESH_ADR}`) && exists(root, `HEAD:${REFRESH_ADR}`);
}
