# ADR-0050: The browser title is cut to 70 characters

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.5b (`m1/s1.5b-page-fixes`)

## Context

G-HTML includes html-validate's `long-title` rule, which fails a `<title>` longer than 70
characters (counted as JavaScript string length). Post and work titles can be longer; the mock
posts that stress layout are, on purpose. The spec doesn't say how a long title is shown in the
browser tab. The gate stays as it is.

## Decision

- `browserTitle` in `src/lib/page/title.ts`, used only by the page shell for `<title>`: a title of
  70 characters or fewer is unchanged. A longer one keeps the whole characters (graphemes, so an
  emoji or an accented letter is never split) that fit in 69, drops trailing space, and ends in
  "…" (one character).
- Only the `<title>` is cut. The visible heading, and any other place a page shows its title,
  stays complete.
- The ellipsis is a typographic mark, not copy, so it doesn't come from `site.yml`.

## Consequences

- Unit tests cover the limits, spaces, surrogate pairs, combining accents and CJK; property tests
  check at least 1,000 random titles each.
- S1.4b (metadata) may show the full title in OG and Twitter cards; that is outside G-HTML's rule.
