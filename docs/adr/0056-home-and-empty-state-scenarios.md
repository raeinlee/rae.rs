# ADR-0056: How the home, navigation and empty-state scenarios measure what they check

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3e (`m1/s1.3e-home-scenarios`)
- Follows: ADR-0035 (restyle split), ADR-0055 (home page and navigation).

## Context

S1.3e adds the scenarios for what S1.3d built: the home page's sections, the navigation, the
empty states (R-CNT-11) and 200% zoom (R-NFR-04). The spec doesn't say how a test zooms a page,
what "empty collections" look like on disk, or what the home page's lists are compared against.

## Decision

1. **200% zoom is a narrower layout.** Browser zoom at 200% lays a page out in half as many CSS
   pixels, so the scenario opens each page 640 by 360 CSS pixels wide, the desktop projects'
   1280 by 720 screen at 200%, and checks that nothing is wider than 640. This works the same way
   in Chromium, Firefox and WebKit; none of them offers page zoom to Playwright directly.
2. **Empty collections are empty folders.** The empty-states scenario copies the sample site and
   leaves its `posts`, `work` and `log` folders in place but empty: real copy, no entries. Git
   keeps no empty folder, so a fresh checkout has no folder at all; that case is not a scenario
   here.
3. **The lists are compared with the site's own lists.** The latest posts must be the first 5 of
   `/posts/` as the page shows it, and the featured work the first 3 featured entries of `/work/`,
   in that page's order. `posts.feature` and `work.feature` already check those lists' order, so
   the home page's code is never used as its own oracle.
4. **The navigation expected on each page** follows from the content the served build read: posts
   when a published post exists, work when an entry exists, about always (ADR-0055 §3). "Every
   page" is every page in `dist/` and an address the site does not serve, as in `design.feature`.
5. **One production build per engine for the empty states.** Its four checks are one scenario,
   so a run builds the sample site three times, not twelve.

## Consequences

- A layout that fits at 320 px with long words can still fail at 640 px (a fixed width between
  the two), so the zoom scenario adds a check that 320 px alone doesn't give.
- When S2.8 turns the latest posts into blocks, scenario 2's oracle stays `/posts/`.
