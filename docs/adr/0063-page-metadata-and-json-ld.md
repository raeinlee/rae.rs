# ADR-0063: Page metadata and JSON-LD

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-05
- Slice: S1.4b (`m1/s1.4b-metadata`)
- Follows: ADR-0064 (JSON-LD is not client JS), ADR-0033 (site copy and the mock fallback), ADR-0050 (browser title limit),
  ADR-0062 (the site's one address).

## Context

R-CNT-05 asks for canonical addresses, a unique title and description per page, Open Graph and
Twitter cards, and JSON-LD (`BlogPosting`, `Person`); R-NFR-05 asks that the structured data
validates and that Lighthouse's SEO score is 100. Every word must come from `site.yml` or the
content (§2.3). The spec doesn't say what describes the pages whose words come only from
`site.yml`, whose name the `Person` carries, what describes a work entry (the `work` collection
has no summary field), or what canonical address the not-found page has.

## Decision

1. **New copy goes in one new group, `meta`,** in `site.yml`: `postsDescription`,
   `workDescription`, `aboutDescription`, `notFoundDescription` and `personName`. The home page
   uses the existing top-level `description`. The keys are required in production (as every key
   is, ADR-0033), and only the mock twin and the sample site hold them; the owner writes the real
   ones. They live in a group of their own, not beside each page's other strings, because a dev
   or preview build replaces a group as a whole when the owner's file lacks one of its keys: a new
   key in `notFound` would put the mock 404 copy on the preview's not-found page. A group that is
   only read in `<head>` changes no page's look.
2. **A work entry's page is described by its role and its organisation**, joined by a comma, for
   example "Lead engineer, European mobile games studio". A redacted organisation is named only
   by its descriptor (R-CNT-08), through the same function the page body uses. No schema field is
   added, so R-CNT-01's field list stays as it is.
3. **Canonical addresses** are the page's path on the site's one address (`SITE_ADDRESS`,
   ADR-0062), so the feed, the sitemap and the canonical links agree, and S7.3 still changes one
   line. Preview deploys therefore name production as canonical, which is what a canonical link
   is for. Lighthouse accepts a canonical on another origin.
4. **The not-found page names no canonical address and no `og:url`.** It answers every unknown
   address with status 404 (R-CNT-02), and its own addresses answer 404 too, so any canonical it
   named would point search engines at an address that is not a page. It still has its own title
   and description, and its Open Graph and Twitter tags.
5. **Open Graph and Twitter tags** repeat the page's whole title (the browser's `<title>` is
   still cut at 70 characters, ADR-0050) and its description. `og:site_name` is the site's
   `name`. Post pages are `og:type` `article` with `article:published_time` set to the post's
   day; every other page is `website`. `twitter:card` is `summary`, since there is no image yet:
   `og:image` and the large card arrive with the OG images in S2.10 (R-CNT-06).
6. **JSON-LD.** The home and about pages carry one `Person`: `personName` and the site's address.
   Each post page carries one `BlogPosting`: headline, description (summary), `datePublished` (the
   post's day), `inLanguage`, `keywords` (tags), `url` and `mainEntityOfPage` (its canonical
   address), and the same `Person` as author. Work pages carry none, so no structured data can
   name an organisation. There is no `dateModified` until amendments exist (M2). The JSON is
   written with every `<` escaped as `<`, so no title or summary can end the script element.
   A JSON-LD block is data, not a script: browsers never run it, the CSP doesn't apply to it, and
   it adds nothing to G-JS's budgets.
7. **No build-clock dates** (P6, G-REPRO): the only date is the post's own.

## Depends on

ADR-0064 (spec-change, merged): a JSON-LD data block is structured data, not client JS (§4.5).
`features/site/posts.feature`'s accepted step "the page holds no script" counted every `<script>`
element, so it failed on the `BlogPosting` block. Its text stays; this slice narrows its step to
ignore `application/ld+json` blocks, and it still fails on any other `<script>` element or any
script the page loads.

## Consequences

- Before a production build, the owner adds the five `meta` keys to `src/content/site.yml`.
  Until then a production build stops and names them, as R-CNT-10 requires.
- The scenarios fail if two pages ever share a title or a description, including two work
  entries with the same role and organisation. The owner then changes one of them.
- S1.6's redaction scenarios can check the metadata with the same steps.
