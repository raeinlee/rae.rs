# ADR-0067: Where the draft scenarios find a draft

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-06
- Slice: S1.7 (`m1/s1.7-drafts-nojs`)
- Follows: ADR-0033 (mock fallback), ADR-0065 (redaction matching), ADR-0066 (mock-only G-VIS).

## Context

R-CNT-04 says a draft never appears in routes, feeds or the sitemap. `features/content/drafts.feature`
checks this on the served preview build: the draft's address answers 404, and no built file
contains its title, summary or address. Those checks need a draft among the posts that build
reads. The spec doesn't say where that draft comes from.

The preview build reads the owner's posts when `src/content/posts/` has any, and the mock posts
otherwise (ADR-0033). Today it has none, so the mock draft added in S1.7 is read. Once the owner
publishes real posts, the mock posts, the mock draft included, are no longer read.

## Decision

1. The served-site draft scenarios take their drafts from the posts the build read, as the posts
   and home steps do. With no draft among them, they fail with "the served site was built from
   no draft post", never pass vacuously.
2. One mock draft, `src/content/_mock/posts/unmined-draft-block.md`, is dated after every other
   mock post, so it would head the latest posts if it ever leaked. Its title, summary and address
   are made up to appear nowhere else.
3. The rules that don't depend on the served content are checked with their own builds of the
   sample site in a temporary copy: a site whose only post is a draft shows "no posts yet", and
   a post with no `draft` field is published.
4. A draft is looked for in every built file, plain and escaped (HTML character references,
   percent-encoding, JSON escapes), in any letter case, with the same helpers as the redaction
   scenario (ADR-0065).

## Consequences

- When the owner's first real posts land (S7.x), the served-site draft scenarios fail until the
  build reads a draft again. The slice that brings real posts chooses one: the owner keeps a
  draft among them, or the scenarios move to a scenario build of the sample site with a draft.
  That slice lists it under "Spec conflicts".
- No page changes. The build of this branch and of `master` are byte-identical.
