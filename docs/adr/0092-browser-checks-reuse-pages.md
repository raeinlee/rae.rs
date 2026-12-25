# ADR-0092: G-FIT, G-A11Y and G-NOJS reuse one page per worker; G-VIS does not

- Status: Proposed in the `gate-change/fit-page-reuse` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-10
- Amended by: ADR-0129 (G-VIS is removed; the rest stands)
- Related: PR #63 (G-BDD's visitor reuses its page), PR #67 (G-A11Y and G-NOJS), ADR-0066
  (G-FIT), ADR-0090 (the `a11y` and `pages` jobs).

## Context

G-A11Y, G-VIS, G-FIT and G-NOJS used Playwright's per-test `page` fixture, so every check made a
new browser context and page: 561 per run across the three engines. PR #63 measured that making
a page is what costs. A new page took 51 ms in Chromium, 248 ms in Firefox and 200 ms in WebKit;
moving an existing page to its next address took 9, 16 and 17 ms.

## Decision

A browser check that reads only the page it opens takes it from its worker:

1. **One page per worker for each set of context settings.** A check names its settings (width
   and height, colour scheme, reduced motion, JavaScript). A check with other settings gets a
   context of its own, made with them; Playwright adds the project's options (device, locale,
   base URL) as it does for the `page` fixture.
2. **Settings set fresh before every check.** The page's viewport is put back before every
   check, whatever an earlier check did; the specs still set their viewport and colour scheme on
   every check.
3. **No HTTP cache.** Each context routes every request, which turns its cache off, as in PR #63.
4. **A new document every check.** Every check navigates. The site sets no cookie and keeps no
   browser storage. A failed test ends its worker and the worker's pages.

G-FIT's copy of the code lives at `gates/e2e/page-reuse.ts`, so an owner-controlled gate imports
nothing from `tests/`. G-A11Y's and G-NOJS's specs use the same code from `tests/e2e/page-reuse.ts`
(PR #67): the label rules keep `tests/e2e/` and `gates/` in separate PRs. Unit tests cover each
copy.

**G-VIS keeps a new page for every screenshot.** With zero tolerance, master's spec matched its
own screenshots in 4 of 4 runs. With reused pages, only 3 of 7 runs matched: a reused Chromium
page sometimes drew the fallback CJK glyphs of one mock work page differently (81 to 88 pixels).
A screenshot gate can't take that.

G-FIT measures text edges, so the same effect could change its results. It didn't: in eight runs
with reused pages, all 102 measurements were identical to master's, in every engine.

## Consequences

- Fewer pages made per run, and less test time; the PRs give the measurements.
- G-A11Y saves less than the others: axe opens a blank page of its own for every check.
- Two copies of the reuse code until an ordinary PR points `tests/e2e/` at the copy under
  `gates/`.
- A new browser check may use the worker's page only if it reads nothing that depends on what an
  earlier check loaded or set. A check that reads network, cache or load timing, or compares
  pixels, keeps a new page.
