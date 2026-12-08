# ADR-0085: Font-independent lengths

- Status: Proposed in the S1.8a PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Slice: S1.8a (`m1/s1.8a-font-widths`, `snapshot-update`)
- Related: ADR-0036 (fonts, fallbacks, the 68-character measure), ADR-0051 (preloads),
  ADR-0084 (S1.8's layout-shift scenarios, which found this), ADR-0007 and ADR-0009 (baselines).

## Context

§5.1 sets prose at most 68 characters wide, and ADR-0036 wrote that as `--measure: 68ch`. The
header's gaps, the tag list's gap and the about page's date margin were also in `ch`.

`ch` is the advance width of "0" in whichever font is showing. While IBM Plex loads, the page
shows its metric-matched fallback (ADR-0036 §1), and the fallback's "0" is not Plex's. So every
length in `ch` changed when the font swapped. S1.8's scenarios (ADR-0084) measured it: with the
fallback, the centred column was 41 px narrower at 1280 px, and the header, the navigation and
the text moved about 20 px sideways when Plex arrived, on every page, in every engine.
`ex`, `ic` and `cap` have the same problem: each measures a glyph of the current font.

They also found a second, smaller shift: in Firefox, until the web font loads, a list's bullet
(`::marker`) makes its line 1.5 px taller than the text's own line height.

## Decision

### 1. Lengths in em, not ch

| Where | Was | Now |
|---|---|---|
| `src/styles/tokens.css`, `--measure` | `68ch` | `40.8em` |
| `src/styles/base.css`, header gap | `2ch` | `1.2em` |
| `src/styles/base.css`, `header ul` gap | `2ch` | `1.2em` |
| `src/styles/posts.css`, `.tags` gap | `2ch` | `1.2em` |
| `src/pages/about.astro`, `.meta span` margin | `1ch` | `0.6em` |

`em` depends only on the font size, which the swap keeps. In both Plex faces the "0" advances
exactly 0.6em: Plex Mono is monospaced at that width, and Plex Sans's figures share it. The
baselines confirm it: Firefox and WebKit draw the 68ch column 652.8 px wide at a 16 px font,
68 × 0.6 × 16. So once Plex has loaded each new length is an exact equivalent: 68 × 0.6 = 40.8,
2 × 0.6 = 1.2, 1 × 0.6 = 0.6.

### 2. A bullet keeps its line's height

`::marker { line-height: 1; }` at the end of `base.css`. A bullet's own line box can then never
be taller than the text's line, so Firefox no longer grows the line while the fallback shows.
With the fonts loaded, it changes no pixel.

### 3. The test

`tests/unit/design/lengths.test.ts` reads every stylesheet in `src/styles/` and every `<style>`
block in `src/**/*.astro`, and fails on any length in `ch`, `ex`, `ic` or `cap`, or their root
forms (`rch`, `rex`, `ric`, `rcap`, which follow the root element's font and swap the same way),
naming the file and the length. Comments and strings are left out. Before the change it failed
with the five lengths above.

## What changes on screen

Pixel-identical once fonts load on macOS in Chromium, Firefox and WebKit, and on Linux in Firefox
and WebKit: there, `68ch` already came to 40.8 × 16 = 652.8 px.

Chromium on Linux rounded `1ch` to a whole 10 px, so `68ch` was 680 px there. Measured from the
committed `index-light-1280` baselines on `master`, at the header's 1 px rule:

| Engine (Linux, CI) | Rule spans | Width |
|---|---|---|
| Chromium | x 300 to 979 | 680 px |
| Firefox | x 314 to 965 | 652 px of full pixels (652.8 px) |
| WebKit | x 313 to 966, both ends anti-aliased | 652.8 px, from x 313.6 |

With `40.8em`, Chromium's column is 652.8 px like the others'. Its columns are 27.2 px narrower,
so prose re-wraps there: 52 Chromium baselines change (the G-VIS failures of S1.8's CI run
48069186746). Firefox's and WebKit's baselines don't. The changed baselines ship in this PR,
with the `snapshot-update` label and one reason each, before S1.8's feature file, because
changed baselines and feature files never share a PR (`docs/plan.md`, design rules for M1, rule 2).

## Consequences

- §5.1's "at most 68 characters wide" holds in Plex: 40.8em is 68 Plex "0"s. A future text face
  whose "0" is not 0.6em would need the measure recomputed; the test still forbids `ch`.
- Once S1.8 (PR #53) merges, its scenarios enforce the behaviour in the browser: with fonts held
  back until the page is shown, no block moves sideways and the header keeps its place
  (ADR-0084 §4). This ADR's unit test keeps the cause out of the CSS.
- Mono text (navigation, metadata) is unaffected in width: Plex Mono's advance is also 0.6em.
