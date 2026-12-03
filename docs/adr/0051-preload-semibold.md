# ADR-0051: Preload the heading face

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.5b (`m1/s1.5b-page-fixes`)
- Amends: ADR-0036 §1 (which files are preloaded).

## Context

G-LH measured CLS 0.03 on S1.3b's `/work/` (limit 0.01, R-NFR-01). Lighthouse names the cause:
the IBM Plex Sans SemiBold Latin1 file loading under the page's heading, which mixes CJK and Latin
text. Headings are set in SemiBold; ADR-0036 preloaded only Sans Regular and Mono Regular, so a
heading was first painted in the fallback (Arial, synthesised bold, matched to Plex Regular's
metrics) and re-wrapped when SemiBold arrived.

## Decision

- The page shell preloads the Latin1 file of every upright face the site sets text in: Sans
  Regular, Sans SemiBold and Mono Regular. The list lives in `src/lib/design/fonts.ts`; a test
  checks it against the faces in `src/styles/fonts.css`, so a new upright face can't be left out.
- Italic is not preloaded: it appears inside prose, below the first screen.
- Chosen over a second, bold metric-matched fallback: the preload removes the swap instead of
  shrinking it, and measured CLS 0 on `/work/`, `/` and 404 (Lighthouse, mobile, 3 runs, S1.3b
  plus this change), with performance 100 and LCP unchanged. A matched fallback stays an option
  if a page's first screen ever depends on italic.
- Still two families (R-NFR-03); about 23 KB (the SemiBold Latin1 file) more requested early on each page.

## Consequences

- The mock copy is unchanged; the CJK and Latin heading on `/work/` still exercises the case.
