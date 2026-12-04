# ADR-0055: The home page's lists, the navigation, and when a section counts as empty

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3d (`m1/s1.3d-home-nav`)

## Context

R-CNT-02 gives the home page "one-line intro, latest 5 blocks, 3 featured work entries, contact
links" (the hero arrives in M3). Q3 lists the latest 5 posts until blocks exist. R-CNT-11 hides
nav links to empty sections, and the home page's work section when the work collection is empty.
The spec doesn't say which featured entries are "the 3", what counts as "no content" for each
section, where contact links come from, or which strings the home page and navigation need.

## Decision

1. **Latest posts:** the first 5 of the posts list's own order, published posts only, newest
   first (ADR-0040). With none, the home page and `/posts/` show `posts.empty` (R-CNT-11).
2. **Featured work:** the first 3 featured entries in the work list's own order (ADR-0043). With
   no featured entry the work section is left out. One pure function, `homeLists` in
   `src/lib/content/home.ts`, holds both rules.
3. **Navigation:** on every page, in the page shell, after the site's name (which links home):
   posts, work and about, in that order. Posts has no link when no post is published (drafts don't
   count); work has none when there are no entries. **The about page always counts as having
   content**, because its bio is a required string, so its link always shows; an empty log only
   hides the log section (ADR-0046). `navSections` in `src/lib/page/nav.ts` holds the rule.
4. **Contact links** are the owner's words and addresses, so they live in `site.yml`: a list of
   `{ label, url }` items. A list counts as written only when it has at least one item and every
   item has a non-empty label and address; otherwise it is missing like any required string: a
   dev or preview build falls back to the mock group, a production build stops and names it
   (R-CNT-10).
5. **New strings, in new groups,** so the owner's existing `home` group keeps showing in dev and
   preview builds until the new ones are written: `homeSections` (`postsHeading`, `workHeading`,
   `contactHeading`, `contactLinks`), `nav` (`label`, the navigation's accessible name, and
   `posts`, `work`, `about`), and `posts.empty`.

## Consequences

- The owner writes the `homeSections` and `nav` groups and `posts.empty` in `src/content/site.yml`
  before a production build. Until then preview builds use the mock groups and show the mock
  marker.
- S1.3e adds the scenarios: the home page's sections, the keyboard walk, and an empty sample site
  that shows `posts.empty` and hides the work section and the posts and work links.
- S2.8 replaces the latest posts with the latest 5 blocks; the rule's place stays the same.
