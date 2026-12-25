# ADR-0130: A page with a scene is shown before its fonts arrive

- Status: Proposed in PR 7 of M3. Accepted when the owner merges it.
- Date: 2026-12-25
- Slices: S3.8, S3.9 (`m3/s3.9-mock-captions`)
- Requirements: R-NFR-01, R-NFR-03, R-ASC-04
- Builds on: ADR-0051 (font preloads), ADR-0084 (late fonts), ADR-0127, ADR-0128 (the scripts)

## Context

With fonts held back, Playwright's WebKit, the engine of Safari, showed nothing of a page with a
scene until the fonts arrived. What we measured:

- An empty script file in place of the scene's own does the same, wherever it stands in the page and
  with `async` too. So the cause is not in what the globe's or the field's code does.
- Without a script, the page's load event comes before the fonts are asked for, and WebKit shows
  the page. A script file delays that event, the fonts then delay it further, and WebKit waits.
- Without the font preloads the 404 page was always shown at once, and the about page mostly.
- The home page has the fault too when its text is in Latin letters only. The mock home page's text
  in other alphabets hid it.

This fits WebKit's source (`LocalFrameView::checkAndDispatchDidReachVisuallyNonEmptyState`): a page
that hasn't finished loading and has too little content that counts is not shown while a font is
pending. An image or an SVG over 32×32 px counts. We did not establish why the pages' text doesn't.

## Decision

Every scene's figure holds an empty `<svg>`, 3rem square, out of the flow and hidden from assistive
technology. It draws nothing and moves nothing. With it, WebKit shows the page at once in the
fallback typeface, as Chromium and Firefox do. A scenario holds the fonts back on all three pages, with
Latin text only.

## Rejected

- **Changing the scripts.** An empty one has the same effect.
- **Dropping the font preloads.** Fonts would arrive later for everyone (ADR-0051), and it didn't
  always help.
- **Loading the script from another script.** The first one would delay the page in the same way.

## Consequences

The fix relies on a rule inside WebKit that no standard promises. If it changes, the scenario fails.
