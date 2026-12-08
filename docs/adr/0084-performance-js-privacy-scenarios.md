# ADR-0084: Layout-shift, script and privacy scenarios

- Status: Proposed in the S1.8 PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Slice: S1.8 (`m1/s1.8-nfr-scenarios`)
- Related: ADR-0010 (G-LH and G-JS), ADR-0036 (fonts and fallbacks), ADR-0051 (preloads),
  ADR-0064 (a JSON-LD block is not client JS), ADR-0085 (font-independent lengths, S1.8a).

## Context

S1.8 adds `features/site/performance.feature` for R-NFR-01, R-NFR-02 and R-NFR-07. G-LH already
measures R-NFR-01's scores. G-JS already measures R-NFR-02's budgets. The plan asks for scenarios
that run in all three engines, with an ADR on how they split the work with G-LH.

Lighthouse measures only in Chromium, and with simulated throttling it records an unthrottled
load. The preloaded fonts reach it before the first paint. So it never sees what happens when
fonts arrive late, and late fonts are exactly the case R-NFR-03's metric-matched fallbacks exist
for.

The first runs found real shifts:

1. **The column moved.** The body was `68ch` wide, and `ch` is the width of "0" in whichever font
   is current. With the fallback, the centred column was 41 px narrower at 1280 px, so the header,
   navigation and text moved about 20 px sideways when Plex arrived. This happened on every page,
   in every engine.
2. **In Firefox, list items shrank by 1.5 px.** Until the web font loads, Firefox lets a list's
   bullet make its line taller than the text's line height.

S1.8a fixed both before this PR, with new Chromium baselines (ADR-0085).
3. **Prose re-wraps.** Metric matching gives the fallback Plex's average width, not the same width
   for every line. So a paragraph can wrap onto one line more or less (35 px on the home page at
   375 px, 25.6 px in long posts), and inline maths moves along its line. A quick trial of
   `font-display: optional` avoided this only in Chromium, but the trial wasn't conclusive (see
   Rejected).

On a normal load the preloaded fonts usually arrive before the page is shown, and then nothing
moved on any page in any engine once 1 and 2 were fixed. Usually, not always: in CI, Firefox
sometimes showed a page before its heading font had arrived, and the heading re-wrapped from two
lines to one when it did.

## Decision

### 1. G-LH keeps every score

R-NFR-01's numbers stay with G-LH, unchanged: performance ≥ 95, LCP ≤ 1.5 s, TBT ≤ 50 ms,
CLS ≤ 0.01 (target 0), mobile, median of 3 runs, on the routes ADR-0010 lists. The scenarios add
what Lighthouse can't see: every route, three engines, two widths (375 and 1280 px), and fonts
that arrive late. They don't compute a score.

### 2. What counts as a move

- **Block-level boxes only.** Inline content (words, links, inline maths) travels with its line.
  A box inside a `<math>` element belongs to its formula. A display formula is a block, so it is
  checked.
- **A move is a change in a box's start, its top-left corner.** The Layout Instability API, which
  CLS is built on, defines a shift the same way. A box that only grows or shrinks moves nothing by
  itself. What it pushes does move, and that is checked.
- **1 CSS pixel of tolerance**, for subpixel rounding.
- **Two moments:** when the page is first shown (the HTML parsed, then two animation frames), and
  once it and its fonts have loaded (the `load` event, `document.fonts.ready`, then two frames).

### 3. Normal load: nothing moves, unless a font arrives late

Nothing is held back, so whether a font arrives before the page is shown depends on timing. The
scenario asks the browser instead of guessing: it counts the web fonts `document.fonts` reports
as loaded at each moment.

- **Every font was loaded when the page was shown:** no box on the page moves between the two
  moments.
- **A font loaded after the page was shown:** that page is held to the late-font rules (§4).

A page can't pass or fail by timing alone: the check that applies depends on what the browser
actually did. Content that moves for another reason (an animation, an image without dimensions)
is caught whenever the fonts were on time.

### 4. Late fonts: only prose may re-wrap (owner decision, 2026-12-08)

Every font request is held until the page has been shown with its fallbacks, then released.
Prose may re-wrap, which moves whatever follows it down by whole lines. Everything else is held to
these rules:

- every page requested a font before it was shown, so the check is never vacuous;
- the header and everything in it keep their place, and the header keeps its height;
- no block moves sideways, so the column stays where it is;
- a text block (a block with no block inside it) that changes height does so by a whole number of
  its line height, which is re-wrapping. A part of a line is not.

These rules don't check how far each block moves down. A block that moves down for some other
reason, with the header, the column and every line height intact, isn't caught. Nothing on the
site can cause that today: lengths don't depend on the font (ADR-0085), and line heights are
fixed.

The font strategy stays as ADR-0036 and ADR-0051 set it: `font-display: swap`, metric-matched
fallbacks, three preloads. No typography changes.

### 5. The fixes are S1.8a's

The two fixes the scenarios needed shipped first, in S1.8a, because they changed Chromium's
baselines on Linux and baselines never share a PR with a feature file (docs/plan.md, design rules
for M1, rule 2). ADR-0085 records them:

- **Widths in `em`, not `ch`:** `1ch` is exactly `0.6em` in both Plex faces, so `68ch` became
  `40.8em`. On macOS, and in Firefox and WebKit on Linux, nothing changed. Chromium on Linux had
  rounded `1ch` to 10 px, making the column 680 px instead of 652.8 px. It now matches the other
  engines.
- **`::marker { line-height: 1 }`:** the bullet can't make its line taller. Its glyph is
  unchanged. Rejected: `font-family: inherit` on `::marker`, which also fixed the shift but swapped
  Firefox's own disc for Plex's smaller bullet.

This PR changes no CSS.

### 6. R-NFR-02: a page with no island holds no script

A page has an island when it has an `<astro-island>` element (R-CNT-02, whitepaper §4.5). A page
without one must hold no `<script>` other than a JSON-LD block (ADR-0064), no event-handler
attribute and no `javascript:` link, the same things G-JS counts (ADR-0010 §3), and must request
no script. The posts scenario's step "the page holds no script" now uses the same check, which
adds the attributes and links to it. G-JS keeps every budget.

### 7. R-NFR-07: no request to another origin

Every request a page sends counts, whether or not it is answered. The pages are loaded in light
and dark, and each page is scrolled to its end, so a request made only in one theme or only lower
down is caught. Hints that make the browser connect ahead of time (`preconnect`, `dns-prefetch`,
`prefetch`, `prerender`) to another origin fail too. `data:` and `blob:` addresses send nothing.

## Rejected

- **"Nothing moves when fonts arrive late," strictly.** No font strategy achieves it in all three
  engines without a typography change. The owner chose the structural rules in §4 instead.
- **`font-display: optional`.** It would reverse ADR-0036, and the owner kept `swap`. In S1.8's
  trial it removed the re-wrapping only in Chromium. That trial released the fonts almost at once,
  inside the roughly 100 ms in which `optional` still uses a font that arrives, so it doesn't show
  how `optional` behaves on a slow connection. A fair trial would release them later.
- **Accounting for every downward move.** A fourth rule required each block to move down by
  exactly its previous sibling's move plus that sibling's change in height. It caught nothing the
  rules in §4 don't catch. It had to model how the browser lays out boxes (normal flow, flex,
  grid, floats, positioned elements), and grids, wrapping flex rows and tables in later milestones
  could make it report shifts that aren't there. Dropped in S1.8 at the owner's request
  (2026-12-08).
- **A layout-shift score computed in every engine.** It would copy Lighthouse's formula into the
  steps. A CLS-style score would also hide where a page moved, which the rules in §4 name.

## Consequences

- A change that moves the header or the column, or changes a line's height, on a late font load
  fails G-BDD in the engine where it happens, with the page and the box named.
- On a normal load, the strict check only applies to pages whose fonts were on time. If CI is
  slow enough that every page gets a late font, only the late-font rules run that time.
- Prose re-wrapping on a late font load is accepted. R-NFR-03's wording ("font swapping causes no
  layout shift") assumes metric matching prevents it. A `spec-change` may restate it (S1.8's PR,
  "Not done / follow-ups").
- A page with an island, from M3 on, is skipped by the R-NFR-02 scenario. G-JS measures its
  budget.
