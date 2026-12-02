# ADR-0038: What the design-system scenarios measure

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Slice: S1.2b (`m1/s1.2b-design-scenarios`)
- Touches: `features/site/design.feature` and its steps, `tests/bdd/steps/design.steps.ts`.

## Context

R-NFR-03, R-NFR-04, R-NFR-09 and R-NFR-10 say what the site must do, but not how a browser test
should measure it. The spec doesn't say:

- whether the metric-matched fallback faces count toward the 2-family limit;
- what counts as a visible focus indicator;
- how to press Tab in WebKit on macOS, where plain Tab skips links;
- what "follows `prefers-color-scheme`" should be compared against.

## Decision

1. **Fonts.** Two checks: what the pages download, and what their stylesheets declare. Each
   downloaded font must come from the site's own origin and start with the WOFF2 signature
   (`wOF2`). Each declared font file must be a `.woff2` on the site's origin. The family limit
   counts `@font-face` families that name font files. The fallback faces only point at fonts
   already installed on the visitor's computer (`local()`) and download nothing, so they don't
   count.
2. **Visible focus.** Each element reached by Tab must have a visible outline, at least 1 px
   wide, with a contrast of at least 3:1 against the page background. That is WCAG 2.2's minimum
   for non-text elements (1.4.11). Tab must reach every visible link and control in page order.
3. **WebKit on macOS** uses Alt+Tab (Option+Tab, the key Safari users press to move between
   links). Everywhere else, including WebKit on Linux in CI, the test presses Tab.
4. **Themes.** In each scheme, the page background and main text colour must equal that theme's
   `--bg` and `--fg`, read from `src/styles/tokens.css`. Their contrast must be at least 4.5:1,
   measured with the same formula as the unit tests.
5. **Every engine (R-NFR-09).** G-BDD runs every scenario in Chromium, Firefox and WebKit, so the
   scenario only checks, in whichever engine runs it, that each page shows its main landmark
   with a level-1 heading that isn't empty. Edge uses Chromium's engine, and iOS Safari uses
   WebKit's.

## Consequences

- A third font family, a font from another site, a non-WOFF2 font, a hidden focus outline, a
  colour that ignores the scheme, or a hidden main area each fails exactly one scenario. Each was
  tried on this branch.
- When later pages add links, the focus scenario checks them with no change.
- If CI's WebKit on Linux skips links on Tab, the focus scenario fails there, and the key choice
  in point 3 is revisited.
