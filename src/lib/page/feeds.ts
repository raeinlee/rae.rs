// The feed, the sitemap's address and robots.txt (R-CNT-02, R-CNT-05, R-NFR-05; ADR-0062).
// SITE_ADDRESS is the one place the site's address is set (Q4): astro.config.mjs hands it to
// Astro, which uses it for the feed's and the sitemap's full addresses. Until the domain is
// chosen (D-2) it is the production Worker's workers.dev address, `rae-rs` (ADR-0094); S7.3
// changes this line.
// Nothing here reads the build clock, so every build writes the same files (P6, G-REPRO).

import { publishedNewestFirst } from '../content/posts.ts';

export const SITE_ADDRESS = 'https://rae-rs.r-lee-intl.workers.dev/';

/** The sitemap index @astrojs/sitemap writes at the site's root. */
export const SITEMAP = 'sitemap-index.xml';

interface FeedPost {
  id: string;
  data: { title: string; summary: string; date: Date; draft: boolean };
}

export interface FeedItem {
  title: string;
  link: string;
  pubDate: Date;
  description: string;
  content: string;
}

/** The feed's items: published posts, newest first, each with its full body as HTML. */
export function feedItems<T extends FeedPost>(
  posts: readonly T[],
  body: (post: T) => Promise<string>,
): Promise<FeedItem[]> {
  return Promise.all(
    publishedNewestFirst(posts).map(async (post) => ({
      title: post.data.title,
      link: `/posts/${post.id}/`,
      pubDate: post.data.date,
      description: post.data.summary,
      content: await body(post),
    })),
  );
}

/** robots.txt: every crawler may read every page, and the sitemap is at the site's address. */
export function robotsTxt(site: URL): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${new URL(SITEMAP, site).href}\n`;
}
