# ADR-0009: Accessibility and visual regression

- Status: Proposed in the S0.4b PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Amended by: ADR-0129 (G-VIS is removed; G-A11Y stays)
- Slice: S0.4b (`m0/s0.4b-a11y-visual`)

## Context

S0.4b adds two gates (§6.1):

- G-A11Y: axe finds 0 violations on every route, in light and dark, at 375 and 1280 px.
- G-VIS: screenshots differ from their baselines by at most 0.1% of pixels.

`docs/plan.md` says visual baselines are generated in CI's Linux container, not on a developer's
machine, and that the pixel limit comes from `thresholds.json`. The specs live in `tests/e2e/`,
which is not owner-controlled, so the gates must not simply trust them (ADR-0008 §5).

## Decision

### 1. What is checked

`gates/scripts/browser-gate.ts` defines the checks, `browserCases()`: every page in `dist/` (the
route finder, ADR-0008), in each theme (`light`, `dark`, set with `prefers-color-scheme`), at
each width (375 and 1280 px, 800 px tall), in Chromium, Firefox and WebKit. The not-found page is
opened at an unknown address. Both specs build their tests from this list, and each test is titled
`<address> <theme> <width>px`. The gate checks that exactly these tests ran and passed in all
three engines (ADR-0008's results check).

### 2. G-A11Y

- `tests/e2e/a11y.spec.ts` runs `@axe-core/playwright` with axe's full rule set and attaches the
  results (`violations` and `toolOptions`) to each test.
- The gate reads those attachments from Playwright's JSON report. It fails a test with any
  violation, with no results attached, or with an axe run that left rules out (`runOnly`, or a rule
  switched off). So a spec that filtered rules, or ignored axe's answer, would still fail.
- **What the first run found:** in dark mode, Firefox's default colours gave text too little
  contrast. The page shell now sets its colours for both themes (`src/styles/base.css`), with
  contrast above 4.5:1 in each (R-NFR-04, R-NFR-10). M1's design system replaces it.

### 3. G-VIS

- `tests/e2e/visual.spec.ts` takes a full-page screenshot of each check, with animations off and
  reduced motion, and compares it with the baseline at Playwright's default path,
  `tests/e2e/visual.spec.ts-snapshots/<page>-<theme>-<width>-e2e-<engine>-linux.png` (ADR-0002 §6).
- **The limit** is `visual.pixelDiff` from `gates/thresholds.json`, 0.1%, passed to Playwright as
  `maxDiffPixelRatio` 0.001 (ADR-0004 §3).
- **Baselines are made on Linux in CI** (ubuntu-26.04, ADR-0001). Fonts and anti-aliasing differ
  between systems, so a baseline from a Mac would never match CI. G-VIS's manifest says
  `"platforms": ["linux"]`, so on any other system the runner reports it skipped without starting
  it; CI is where it runs (ADR-0015, which moved this check out of `browser-gate.ts`).
- **New baselines.** The gate runs with `--update-snapshots=missing`. Playwright then writes a
  missing baseline instead of skipping the comparison, and never changes an existing one. The gate
  fails on every missing baseline, and copies the files Playwright wrote into
  `reports/playwright/new-baselines/`, which CI uploads. The slice that adds a page downloads them
  from that run's artifact, commits them, and names the run in its PR. Adding a baseline needs no
  label (ADR-0007).
- **Changing a baseline** needs the `snapshot-update` label and a reason per file: the gate's last
  step is the snapshot rule, `snapshots.ts visual` (ADR-0007).

### 4. Dependencies

`@axe-core/playwright` 4.14.1, for development only, with `axe-core` 4.14.1. Both are MPL-2.0
(ADR-0001, Consequences): the owner decides before S0.5c whether G-DEPS allows them as dev-only
tools. They never reach the built site.

## Consequences

- A new page is checked by both gates without a gate change. G-VIS fails until its baselines,
  made by CI, are committed.
- G-VIS can't run on a Mac. `pnpm gauntlet` there reports it skipped; CI decides.
