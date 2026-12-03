# ADR-0040: The posts list, post pages and how dates are written

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3a (`m1/s1.3a-posts`)
- Touches: `src/pages/posts/`, `src/lib/content/dates.ts`, `src/lib/content/posts.ts`,
  `src/lib/content/site.ts`, `src/styles/posts.css`.

## Context

R-CNT-02 gives `/posts/` (newest first) and `/posts/<slug>/`. The spec doesn't say:

1. how a date is written on the page;
2. how two posts of the same day are ordered;
3. which posts count as published before drafts get their own scenarios (R-CNT-04, S1.7);
4. which strings the pages need from `site.yml`.

## Decision

1. **Dates are written as the day, `YYYY-MM-DD` (ISO 8601), read in UTC,** in monospace like the
   rest of the metadata (§5.1), inside `<time datetime="YYYY-MM-DD">`. No locale, time zone or
   build clock is involved, so every build writes the same bytes (P6, R-NFR-08), and the form
   matches the block timestamps M2 will show. `src/lib/content/dates.ts` is the site's one date
   formatter; other pages use it.
2. **Newest first; posts of the same day by their address** (the file name), so the order never
   depends on the order files are read.
3. **Published means `draft` is not true.** Drafts get no page and no row in the list. S1.7 adds
   the scenarios for R-CNT-04 and the feed and sitemap.
4. **A `posts` group in `site.yml`:** `listTitle` (the list's browser title), `listHeading` (its
   heading), `dateLabel` and `tagsLabel` (the labels before a post's date and tags). The post
   page's browser title is the post's title and its description the post's summary.
5. Each title carries the post's `lang` and `dir="auto"`, so right-to-left titles lay out
   correctly; the body carries the post's `lang`.

## Consequences

- The owner writes four new strings in `src/content/site.yml`. Until then, preview builds use the
  mock group and show the mock marker; a production build stops and names them (R-CNT-10).
- If the owner wants a written-out date ("14 March 2026"), it changes in `dates.ts` only, and needs
  month names from `site.yml`.
- S2.8 adds the block columns to the list and replaces the same-day tie-break with block height.
