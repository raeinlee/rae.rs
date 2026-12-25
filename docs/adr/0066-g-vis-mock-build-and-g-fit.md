# ADR-0066: G-VIS screenshots a mock-only build; G-FIT checks that the real build fits

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-06
- Amended by: ADR-0129 (G-VIS, its mock-only build and the one-time refresh are removed; G-FIT stays)
- Change: owner-authorised `gate-change` (`gate/g-vis-mock-build`)
- Follows: ADR-0007 (snapshot rule), ADR-0008 (browser gates judge results), ADR-0009 (G-A11Y and
  G-VIS), ADR-0033 (mock fallback), ADR-0054 (tall pages in slices). Amends ADR-0009 and
  ADR-0033 only as stated here.

## Context

G-VIS screenshots the repository's preview build. Since the owner's `src/content/site.yml` has
complete copy groups, ADR-0033 §2 puts the owner's copy on every page of that build. So every
wording edit changes every baseline: after 84d7166 and 9731428 (nav labels), master's G-VIS
failed on 194 of 204 screenshots, every page, both themes, both widths, while every other gate
passed. From S7, every edit to a real post would do the same. G-VIS exists to catch unintended
visual changes made by code, styles and components, not by the owner's words.

Copy can still break a layout: a label too long for its box. That needs a check that doesn't
depend on what the words are.

## Decision

### 1. G-VIS runs on a mock-only build

- G-VIS makes a clean copy of the source (as G-REPRO does) and builds it as a preview build with
  `CONTENT_ROOT` pointing at a folder in the copy holding only a copy of `src/content/_mock/`.
  With no `site.yml` and no real entries there, ADR-0033's fallback takes every copy group and
  every collection from mock content. Nothing under `src/` changes.
- G-VIS reads its pages (`browserCases`) from that build and runs `tests/e2e/visual.spec.ts`
  unchanged inside the copy, so the copy's `wrangler dev` serves the mock build (ADR-0019). The
  repository's `dist/`, which G-A11Y, G-NOJS, G-BDD, G-HTML, G-LINK, G-REDACT and the others
  check, is not touched. The copy is removed afterwards.
- Missing baselines are copied to `reports/playwright/new-baselines/` and the working tree, as
  before. The 0.1% limit, the three engines, both themes, both widths, the tall-page slices
  (ADR-0054) and the `snapshot-update` rule (ADR-0007) are unchanged.
- The build uses no build-clock date; two mock-only builds in different folders were
  byte-identical when this was written.

**What G-VIS now catches:** any visual change from code, styles, components or
`src/content/_mock/`. **What it no longer catches:** anything that only shows with the owner's
copy or entries, which is why G-FIT exists. Baselines change only when code, styles or mock
content change.

### 2. New gate G-FIT: content fits its layout

On every page of the real `dist/` (the routes helper, never a list), in Chromium, Firefox and
WebKit, at 375 and 1280 px, in the default theme (themes change colour, not layout):

1. **The page never scrolls sideways:** `scrollWidth <= clientWidth` on `<html>`.
2. **No text spills out of its box:** every visible piece of text (each non-empty text node
   under `<body>`, outside `script`, `style` and `template`) lies, side to side, within every
   HTML ancestor up to `<body>` whose `display` isn't `inline` or `contents`, allowing 1 px for
   rounding. Text that overflows a box with `overflow: hidden` counts as spilled: it is cut off.
3. **Scrolling on purpose is allowed:** text with an ancestor whose `overflow-x` is `auto` or
   `scroll` (code blocks, wide math, wide tables) is exempt from rule 2. Rule 1 still applies,
   so the scrolling box itself must fit the page.

`gates/e2e/fit.spec.ts` measures each page and attaches the result; `gates/scripts/fit.ts`
judges the results, not the spec's settings (ADR-0008 §5), and fails a test that measured no
text. No baselines and no copy are involved. The spec and its Playwright config live under
`gates/e2e/`, owner-controlled, because a `gate-change` PR may not add files under `tests/e2e/`
(§6.3); the config reuses `playwright.config.ts`'s e2e projects and server.

The mock posts `long-unbroken-word`, `code-sampler`, `math-sampler`, `cjk-and-emoji`,
`right-to-left` and `ten-thousand-words` pass, so the rule isn't too strict. Two G-SELF patches
prove each check alone: a nav that can't shrink below 480 px (rule 1 only) and headings that
don't wrap and are cut off (rule 2 only).

**What G-FIT catches:** real or mock copy too wide for its box at a phone's or a desktop's width,
in any engine. **What it doesn't catch:** text that overflows only vertically out of a box of
fixed height, overlap between boxes, colour, and anything G-VIS sees.

G-FIT runs in the `pr` profile, in CI's `pages` job, and its patches in `selftest-pages`. It is
a browser gate, so `pnpm gauntlet:quick` leaves it out.

### 3. The one-time baseline refresh (owner's choice)

The baselines made from the owner's copy (c60b142, S1.3d) don't match the mock-only build. A
`gate-change` PR may not change baselines and a `snapshot-update` PR may not change gates
(§6.3), so neither could go green alone. The owner chose a one-time exception: this PR deletes
the stale G-VIS baselines and commits new ones from its own CI run's
`reports/playwright/new-baselines/` artifact, as S1.3d did, and the owner reviews the images.
`gates/scripts/baseline-refresh.ts` lets the label rule and the snapshot rule allow exactly
that: in the change that brings this ADR (its base commit doesn't contain the ADR, and the
checked-out commit does), changes under `tests/e2e/visual.spec.ts-snapshots/` need neither the
`snapshot-update` label nor per-file reasons, and the label rule lets the `gate-change` PR make
them. Once this PR merges, the base contains the ADR, so no PR can use the exception again. The
rule doesn't ask for the label, because G-SELF's runs see no labels and its control run of G-VIS
must pass with the new baselines.

### 4. Self-test patch for G-VIS

`G-VIS--text-color.patch` no longer applied to `Page.astro`, whose head changed after it was
written. It is regenerated with the same change (light-theme text turns dark blue).

## Consequences

- The owner's copy edits no longer turn G-VIS red; G-FIT turns red only if new words don't fit.
- G-VIS builds the site a second time, adding about a minute to the `pages` job.
- S1.7 can start once this is merged and master is green.
