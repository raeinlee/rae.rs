# ADR-0131: G-LH measures `/about/`

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-25
- Requirements: R-NFR-01, R-NFR-05 (neither changes)
- Change: whitepaper 0.21.1, §6.1 (G-LH's row)
- Amends: ADR-0010 §1 (the pages G-LH measures)

## Context

G-LH measured `/`, one post, `/work/`, `/chain/` and the not-found page (ADR-0010). `/about/` had no
script when that list was made. Since M3 it has the globe: a script and its coastlines, with the
largest budget of the three scene pages (R-NFR-02). M3's QA found that a slowdown there would pass CI
(`docs/qa/M3.md`, G1).

## Decision

1. **G-LH also measures `/about/`,** right after `/work/`: 3 runs, with the same settings, and the
   medians against the same limits as every other page. Every page with a scene is now measured.
2. **No limit and no setting changes.** If `/about/` is ever missing from `dist/`, the report names it
   among the skipped pages, like the others.
3. **The `publish` profile stays as it is:** the home page and one changed post (D-29).
4. **G-LH's self-test patch stays as it is.** It slows every page, so it covers the new one too.

## Consequences

- Three more Lighthouse runs each time G-LH runs.
- One more page that measurement noise can fail. TBT is the closest limit: 50 ms.
- `/verify/` and `/search/`, which will also have scripts, are not on the list. Whether to add them is
  a question for M4 and M6.
