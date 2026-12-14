// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { buildContent } from './src/lib/content/build.ts';
import { markdown } from './src/lib/markdown/pipeline.ts';
import { SITE_ADDRESS } from './src/lib/page/feeds.ts';

// Static output only (R-NFR-06, whitepaper §4.1). Posts and work entries are Markdown only
// (R-CNT-01, ADR-0076). Math and code render at build time through one Markdown pipeline
// (R-CNT-07, ADR-0039). The site's address, set in one place (Q4), gives the feed and the
// sitemap their full addresses; the sitemap lists every page but the not-found page, with no
// dates, so every build writes it alike (R-CNT-05, R-NFR-05, ADR-0062).
// Before Astro reads any content, the content step fills the build's one content root for its
// mode and projects it (§4.3, §4.6.1, ADR-0109): every build, check and dev server runs it, and
// stops when it fails. Serving dist/ needs no content.
const content = {
  name: 'content',
  hooks: {
    /** @param {{ command: string }} options */
    'astro:config:setup': ({ command }) => {
      if (command !== 'preview') buildContent(process.env, process.cwd());
    },
  },
};

export default defineConfig({
  output: 'static',
  site: SITE_ADDRESS,
  integrations: [content, sitemap()],
  markdown,
});
