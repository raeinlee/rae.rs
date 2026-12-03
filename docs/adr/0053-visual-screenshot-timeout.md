# ADR-0053: More time for full-page screenshots of very tall pages

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3a (`m1/s1.3a-posts`)

## Context

G-VIS takes a full-page screenshot of every page (ADR-0009). Design rule 4 in `docs/plan.md`
asks for a 10,000-word mock post. At 375 px that page is very tall, and in CI run 47186676967
Firefox and WebKit ran out of Playwright's default 5 s to capture it twice and compare, in light
and dark. Chromium and the 1280 px shots passed. The gate judges results, not Playwright settings
(`gates/scripts/playwright-gate.ts`), and `tests/e2e/visual.spec.ts` is not owner-controlled.

## Decision

- The screenshot comparison in `tests/e2e/visual.spec.ts` gets 30 s, and each visual test 60 s.
- Nothing about the comparison changes: the same full page, the same pixel-difference limit from
  `gates/thresholds.json`, the same baselines rule.
- The mock post stays at 10,000 words; shortening it would hide the case it exists to test.

## Consequences

- A page that genuinely can't be captured in 30 s still fails G-VIS.
- G-VIS may take a little longer in CI on tall pages.
