# ADR-0040: The posts list, post pages and how dates are written

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3a (`m1/s1.3a-posts`)

## Context

R-CNT-02 gives `/posts/` (newest first) and `/posts/<slug>/`. The spec doesn't say how a date is
written, how posts of the same day are ordered, which posts count as published before drafts get
their scenarios (R-CNT-04, S1.7), or which strings the pages need from `site.yml`.

## Decision

1. **A date is written as its day, `YYYY-MM-DD`, read in UTC**, in monospace like other metadata
   (§5.1), inside `<time datetime>`. No locale, time zone or build clock is involved, so builds
   stay identical (P6, R-NFR-08). `src/lib/content/dates.ts` is the site's one date formatter.
   The about page's log (ADR-0046) uses it too, in place of its own copy (owner, 2026-12-04).
2. **Newest first; posts of the same day by their address**, in English collation like the log's
   titles (ADR-0046), so the order never depends on the order files are read or on the machine's
   locale. S2.8 replaces the tie-break with block height.
3. **Published means `draft` is not true.** Drafts get no page and no row. S1.7 adds R-CNT-04's
   scenarios.
4. **A `posts` group in `site.yml`:** `listTitle`, `listHeading`, `dateLabel`, `tagsLabel`. A post
   page's browser title is the post's title (cut to 70 characters, ADR-0050), its description the
   post's summary.
5. Titles carry the post's `lang` and `dir="auto"`, so right-to-left titles lay out correctly.

## Consequences

- The owner writes four strings in `src/content/site.yml`. Until then preview builds use the mock
  group and show the mock marker; a production build stops and names them (R-CNT-10).
- A written-out date ("14 March 2026") would change `dates.ts` only, with month names from
  `site.yml`.
