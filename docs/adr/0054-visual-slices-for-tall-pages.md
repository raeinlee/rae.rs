# ADR-0054: Pages taller than 32,767 px are compared in slices

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Amended by: ADR-0129 (superseded: G-VIS and its slices are removed)
- Slice: S1.3a (`m1/s1.3a-posts`)

## Context

G-VIS compares a full-page screenshot of every page with its baseline (ADR-0009). Design rule 4
in `docs/plan.md` asks for a 10,000-word mock post. At 375 px, with CI's Linux fonts, that page
is taller than 32,767 px, and Firefox and WebKit refuse to take a screenshot that tall ("Cannot
take screenshot larger than 32767 pixels on any dimension", CI run 47191566120). Chromium has no
such limit, and on macOS the page is shorter, so it never showed locally. A first attempt that
gave screenshots more time (reverted in this PR) didn't help, because the browsers refuse rather
than run slowly.

The gate judges results, not Playwright settings (`gates/scripts/playwright-gate.ts`): every
page's visual test must run and pass in all three engines. `tests/e2e/visual.spec.ts` is not
owner-controlled.

## Decision

- A page up to 32,767 px tall is compared exactly as before: one full-page screenshot, under the
  same baseline name.
- A taller page is compared in consecutive slices of 16,000 px from the top, each against its own
  baseline, named like the full-page one with `-part1`, `-part2`, …. The last slice ends at the
  bottom of the page. Each slice uses the same pixel-difference limit.
- The page's height is measured after its fonts have loaded, in each engine, so each engine gets
  the number of slices its own rendering needs.
- The mock post stays at 10,000 words; shortening it would hide the case it exists to test.

## Consequences

- Every pixel of a tall page is still compared, in every engine.
- If a page grows or shrinks past a slice boundary, its slice baselines appear or disappear; adding
  them needs no label, and changing or deleting existing ones needs `snapshot-update` like any
  baseline.
- No existing baseline changes: no page on `master` is that tall.
