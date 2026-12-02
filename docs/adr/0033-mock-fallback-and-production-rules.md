# ADR-0033: Mock fallback and production rules

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-02
- Slice: S1.1b (`m1/s1.1b-mock-fallback`)
- Follows: ADR-0019 (`SITE_ENV`), ADR-0032 (content collections).

## Context

R-CNT-10 asks dev and preview builds to fall back to mock content for any copy or collection
with no real content, and to mark the site when they do. Production builds (`SITE_ENV=production`)
must fail if anything they publish comes from mock content, or if `site.yml` lacks a required
string. The plan says the copy falls back "per string group", and the collections "per
collection". The whitepaper doesn't define a string group, what counts as a collection with real
content, or what an unexpected `SITE_ENV` means.

## Decision

1. **`SITE_ENV`.** `production` makes a production build. Unset, empty or `preview` makes a
   preview build, as ADR-0019 requires. Any other value stops the build, naming the value, so a
   typo such as `prod` can't quietly become a preview build at launch.
2. **String groups.** A group is the first part of a required string's path: `lang`,
   `description`, `home`, `notFound` and `footer`. In dev and preview builds, a group comes from
   the owner's `site.yml` when that file has every required string in it, and otherwise, as a
   whole, from `_mock/site.yml`. A group never mixes the two files, so a page never shows half
   real and half mock copy. A `site.yml` marked `mock: true` is used but counts as mock.
3. **Collections.** In dev and preview builds, a collection reads the owner's folder when that
   folder holds at least one file of the collection's types (Markdown and MDX, or YAML for the
   log), and otherwise only the mock folder. Real and mock entries are never mixed in one
   collection. This settles ADR-0032's open question of which entry wins when both share an id.
4. **Production.** A production build reads only `site.yml` and the owner's folders, never
   `_mock/`, even when a collection is empty (R-CNT-11 needs empty collections to build). It
   stops, naming the file and cause, when `site.yml` is missing, lacks a required string, or is
   marked `mock: true`, and when any entry is marked `mock: true` (the error names the entry's
   file and the field `mock`). Rejecting mock entries when they load covers every page, feed and
   sitemap entry built from them, now and when those pages arrive.
5. **The marker.** The footer marker shows when any group of copy or any collection came from
   mock content. A production build never shows it, because nothing in it can be mock.
6. **Where the files are.** Both `site.yml` files live in the content folder (`CONTENT_ROOT`, by
   default `src/content`), so build scenarios can supply their own. This amends ADR-0032 §1: the
   site copy loader reads `CONTENT_ROOT` too.
7. **Sample site.** `tests/fixtures/sample-site/` holds fictional copy and one entry per
   collection, not mock-marked, so a production build of it succeeds. It is read only when
   `CONTENT_ROOT` points at it, and is never deployed. G-MOCK (S1.1c) builds it.

## Consequences

- The repository's own preview build is unchanged: it has no real content, so everything comes
  from `_mock/` and the marker shows, as before.
- A `SITE_ENV=production` build of the repository fails today, naming `src/content/site.yml`.
  Hosting builds use `SITE_ENV=preview` until launch (S7.3), so deploys are unaffected.
- When the owner writes `site.yml`, each complete group replaces its mock group at once; an
  incomplete group keeps showing mock copy, with the marker, until it is finished.
