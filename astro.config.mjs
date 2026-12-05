// @ts-check
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { markdown } from './src/lib/markdown/pipeline.ts';
import { SITE_ADDRESS } from './src/lib/page/feeds.ts';

// Static output only (R-NFR-06, whitepaper §4.1). MDX for posts and work entries (R-CNT-01).
// Math and code render at build time through one Markdown pipeline, which MDX inherits
// (R-CNT-07, ADR-0039). The site's address, set in one place (Q4), gives the feed and the
// sitemap their full addresses; the sitemap lists every page but the not-found page, with no
// dates, so every build writes it alike (R-CNT-05, R-NFR-05, ADR-0062).
export default defineConfig({
  output: 'static',
  site: SITE_ADDRESS,
  integrations: [mdx(), sitemap()],
  markdown,
});
