# ADR-0125: G-BENCH runs alone, in the `rest` job

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-23
- Requirements: R-ASC-09
- Whitepaper: 0.19.1, §6.1 (the G-BENCH row), §6.4
- Builds on: ADR-0002 (manifests), ADR-0004 (limits that only warn), ADR-0014 (`exclusive`),
  ADR-0059 (a new gate lands in `rest`)

## Context

G-BENCH times one torus frame. A new gate lands in CI's `rest` job, beside G-MUT, which keeps every
core busy for minutes, and up to four gates run there at once. A timing taken during that would
measure the other gates.

## Decision

1. **`"exclusive": true` in G-BENCH's manifest, and no workflow change.** The runner starts exclusive
   gates first, one at a time, and starts nothing else until the last has finished. G-MUT is exclusive
   too, so the two never overlap: G-MUT ends, G-BENCH runs, then the other gates start. The same holds in
   a local run and in G-SELF, which proves its patches one after another. A test pins the setting.
2. **Vitest bench, with its own settings file** (`gates/vitest.bench.config.ts`). The benchmark runs
   without coverage instrumentation or the property-test setup, and never as part of G-UNIT or G-COV.
3. **What is timed:** `renderFrame` with the real `torus` scene at 64×32 and cell aspect 0.6, turning a
   little each frame, for at least one second and 100 frames after Vitest's warm-up. The gate judges the
   median, which a few interrupted frames can't move, unrounded, against `bench.torus` (fails) and
   `bench.torusTarget` (warns). It fails if there is no single median, or if the frame drawn isn't a
   torus-sized drawing.
4. **Profiles `pr` and `quick`.** §6.1 names the gates quick leaves out, and G-BENCH isn't one. It takes
   about two seconds.
5. **The self-test patch waits on the clock,** 10 ms per frame, instead of counting loops, so it passes
   the 8 ms limit on any machine.

## Consequences

- The gate report shows the median and its change from `master`. The change is information only:
  G-RATCHET compares coverage and mutation scores, not timings, which vary between CI machines.
- Other programs on a developer's Mac, or other tenants of a CI host, can still slow a run. The median and
  the distance to the limit (a clean frame takes well under 1 ms) absorb that.
- Rejected: a CI job of its own. It would add a checkout and an install to every PR for two seconds
  of work, and change the workflow, the impact plan and their tests, for isolation the runner already gives.
