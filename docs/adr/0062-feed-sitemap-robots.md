# ADR-0062: The feed, the sitemap and robots.txt

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-05
- Slice: S1.4a (`m1/s1.4a-feeds`)
- Follows: ADR-0001 (stack: `@astrojs/rss` 4.x, `@astrojs/sitemap` 3.x), ADR-0022 (reproducible
  build), ADR-0039 (math and code pipeline), ADR-0040 (posts list order).

## Context

R-CNT-05 asks for a full-content RSS feed and a sitemap, R-NFR-05 for a valid sitemap and
`robots.txt`, and R-CNT-02 lists `/rss.xml`, the sitemap and `/robots.txt` as routes. Feeds and
sitemaps need full addresses, but the domain is chosen only in M7 (D-2). The spec doesn't say
what the feed's channel is called, where the sitemap lives, or what "full content" means for an
MDX post.

## Decision

1. **The site's address is set in one place** (Q4's default): `SITE_ADDRESS` in
   `src/lib/page/feeds.ts`, the production `workers.dev` address,
   `https://personal.r-lee-intl.workers.dev/`. `astro.config.mjs` hands it to Astro as `site`.
   S7.3 changes that one line. Preview deploys use the same address in their feed and sitemap,
   so a preview's feed points at production; previews are never crawled.
2. **The packages** are the ones ADR-0001 names, at the newest version in its major:
   `@astrojs/rss` 4.0.20 and `@astrojs/sitemap` 3.7.7, both MIT and used only at build time.
3. **The feed** is `/rss.xml`, RSS 2.0. Its channel takes the site's `name` and `description` and
   its `lang` from `site.yml`, so it adds no new copy. It holds every published post in the order
   of `/posts/` (newest first, ADR-0040). Each item has the post's title, address, date and
   summary, and its whole body as HTML in `content:encoded`, rendered by the same pipeline as the
   post page. MDX posts are rendered through Astro's container with MDX's renderer, so maths
   (MathML) and highlighted code reach the feed as the page shows them, and no script does.
4. **The sitemap** is `@astrojs/sitemap`'s: `/sitemap-index.xml`, naming `/sitemap-0.xml`. It lists
   every page except the not-found page, which the integration leaves out by itself. Pages that
   are not built, such as drafts, are never in it.
5. **robots.txt** lets every crawler read every page and names `/sitemap-index.xml` at the site's
   address. It holds no visitor copy.
6. **No build-clock dates** (P6, G-REPRO). The feed has no `lastBuildDate`, and the sitemap has
   no `lastmod`, `changefreq` or `priority`. Each item's date is the post's own.
7. **Every page names the feed** with `<link rel="alternate" type="application/rss+xml">` in its
   head, titled with the site's name, so a feed reader given any page finds it. It changes no
   page's look.
8. **The scenarios read the feed and sitemaps as XML in the browser**, as a feed reader or a
   crawler would, in all three engines. The feed's order is compared with `/posts/` as the page
   shows it, and each item's body with the text of its post page's body, so the feed's code is
   never its own test. "Every page" for the sitemap is every page in `dist/` but the not-found
   page.

## Consequences

- When the domain is chosen, one line changes, and the scenarios follow it, since they read the
  same constant.
- R-CNT-04's draft scenarios (S1.7) can check the feed and the sitemap with these steps' parsing.
- The feed's validation against an RSS validator is part of S7.4's launch checklist.
