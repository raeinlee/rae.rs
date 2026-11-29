# ADR-0015: Gates and steps bound to a platform

- Status: Proposed in the `gate/platform-gates` PR (owner-directed `gate-change`). Accepted when
  the owner merges it.
- Date: 2026-11-30
- Amends: ADR-0002 §1 (manifest fields), ADR-0009 §3 (where G-VIS decides to skip), ADR-0013
  (the ratchet runs as two steps).

## Context

Some checks only mean something on CI's platform, Linux:

- G-VIS compares screenshots with baselines made on Linux; fonts differ on a Mac. It skipped
  itself on other systems, from inside `browser-gate.ts`.
- G-RATCHET compares this run's coverage and mutation scores with master's, which CI measured on
  Linux. On a Mac, code that only runs on Linux (for example the `--with-deps` branch in
  `playwright-gate.ts`) is never covered, so the comparison failed on every local run, `master`
  included. It also spent 8 to 50 s downloading master's reports.

The owner asked for this to be declared, not hidden in each script.

## Decision

### 1. `platforms`

A gate manifest may say `"platforms": ["linux"]` (names as Node's `process.platform` gives them).
A step in `run` may be written `{ "cmd": "<command>", "platforms": ["linux"] }` instead of a
plain command.

- **Elsewhere, skipped and said so.** A gate meant for another platform is not started, and
  neither are the shared steps only it needs; its report says `skip` with
  `runs on linux only; this is darwin.` A step meant for another platform is not started; the
  log says so, the step's report entry carries `skipped`, and if the gate passes its `reason`
  names the skipped step, so a partial run never looks like a full one.
- **In CI, a failure.** When `GITHUB_ACTIONS` is `true`, a gate or step meant for another
  platform fails instead: CI must run every gate and every step. If CI's runner ever changes
  system, the gauntlet goes red rather than quietly checking less.
- The key is the platform, not "local versus CI": a developer on Linux runs everything.

### 2. The two uses

- **G-VIS**: `"platforms": ["linux"]`. The check in `browser-gate.ts` is removed, and its test
  with it; the runner's tests cover the skip, and a test pins G-VIS's manifest to Linux.
- **G-RATCHET** runs as three steps: `ratchet.ts thresholds` (everywhere: a limit in
  `gates/thresholds.json` looser than master's fails), `ratchet.ts scores` (Linux only: scores
  against master's latest successful run) and `labels.ts`. Each step adds to the gate's result.
  `ratchet.ts` with no argument still checks both.

## Consequences

- On a Mac, the local gauntlet no longer fails G-RATCHET on a platform difference, and no longer
  downloads master's reports. A real score drop is caught in CI, which decides (§6.7).
- The threshold half of G-RATCHET, and its self-test patch, still run and fail locally.
- Verdicts in CI do not change: CI runs on Linux, where every gate and step runs as before.
- A future check that only holds on one system declares it in its manifest the same way.
