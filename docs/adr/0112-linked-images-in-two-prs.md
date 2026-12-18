# ADR-0112: Linked images land in two PRs, and the details the spec leaves open

- Status: Proposed in the S2.4a PR (`m2/s2.4a-linked-images`). Accepted when the owner merges it.
- Date: 2026-12-18
- Change: none to the whitepaper
- Whitepaper: 0.17.0, §2.3, §4.8, R-NFR-01, R-NFR-06
- Builds on: ADR-0105 (linked images), ADR-0106 (image hosts in `site.yml`), ADR-0066 (G-VIS's
  mock build)

## Context

S2.4a asks for a mock post that shows the placeholder image and a linked thumbnail. G-VIS
screenshots every page of the mock build, and the posts list (and, for a recent date, the home
page) lists every mock post, so any new mock post changes existing baselines. Design rule 1 in
`docs/plan.md` forbids changed baselines and feature files in one PR. §4.8 also leaves some
details open: the placeholder's address, what counts as a hostname, and where the build writes
`img-src`.

## Decision

1. **Two PRs.**
   - **PR A (this one, S2.4a, unlabelled):** the code, the new feature file and its scenario. The
     mock post lives under `tests/fixtures/linked-images/posts/`, marked `mock: true`. The scenario
     copies it into the mock tree of a clean copy of the repository and builds that for preview
     (`site-build.ts`), so no page G-VIS covers changes and no existing baseline changes.
   - **PR B (S2.4b, labelled `snapshot-update`):** moves the mock post into
     `src/content/_mock/posts/`, points the scenario's steps at the served mock build (the feature
     file stays as merged), adds the new post's baselines and updates the posts list's (and, if the
     post is among the five newest, the home page's), with a one-line reason each.
2. **The placeholder** is `/mock-image.svg`: a plain 4:3 grey SVG, so a 16:9 box shows it
   letterboxed and the scenario can tell the image's shape from its box's. The build writes it into
   `dist/` only outside production, after Astro, and only builds outside production accept an image
   at that address. No other relative address is accepted, in any build.
3. **A bare lowercase hostname** is two labels or more of `a-z`, `0-9` and inner hyphens, at most
   63 characters each and 253 in all, whose last label starts with a letter: so no scheme, port,
   path, wildcard, trailing dot, upper case or IP address. A missing or `null` `image_hosts` is no
   hosts; anything but a list fails the build, naming the file.
4. **An image address** is accepted when it is `https:`, names no port and no user, and its host
   is exactly `i.ytimg.com` or a listed host (no subdomain matching). An address with a port is
   refused because `img-src` names bare hosts, which would block it anyway.
5. **`img-src`** is `'self' data: i.ytimg.com` followed by the listed hosts in `site.yml`'s order,
   each once. After Astro, the build replaces the `img-src` directive of every
   Content-Security-Policy in `dist/_headers` with it, and fails if there is none. `public/_headers`
   keeps `img-src 'self' data:`, which the build completes.
6. **Boxing happens in the Markdown pipeline** (`src/lib/markdown/images.ts`, strict tier): each
   `<img>` gets `loading="lazy"` and `referrerpolicy="no-referrer"` and is wrapped in
   `<span class="linked-image">`. The stylesheet (light tier) draws the box: 16:9 at the column's
   width, `--rule` background, `object-fit: contain`. A linked image keeps its link around the box.
7. **The mock post's video thumbnail** uses the placeholder too and links to a reserved example
   address (`video.example.org`), so no test reaches YouTube or any other host. The mock
   `site.yml` lists `images.example.com`, which no mock content links, so no build requests it.

## Consequences

- PR A changes no baseline; PR B changes baselines and no feature file.
- Until PR B merges, the preview deployment shows no image: the post is only in the scenario's
  build.
- The scenario builds the site once per engine, which adds a few seconds to G-BDD.
- No gate changes.
