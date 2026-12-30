// @ts-check

import { fileURLToPath } from 'node:url';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { buildContent } from './src/lib/content/build.ts';
import { buildChain, publish } from './src/lib/content/chain.ts';
import { finishImages } from './src/lib/images/finish.ts';
import { markdown } from './src/lib/markdown/pipeline.ts';
import { finishDocuments } from './src/lib/page/document-types.ts';
import { SITE_ADDRESS } from './src/lib/page/feeds.ts';
import { finishRobots } from './src/lib/page/robots-header.ts';

// Static output only (R-NFR-06, whitepaper §4.1). Posts and work entries are Markdown only
// (R-CNT-01, ADR-0076). Math and code render at build time through one Markdown pipeline
// (R-CNT-07, ADR-0039). The site's address, set in one place (Q4), gives the feed and the
// sitemap their full addresses; the sitemap lists every page but the not-found page, with no
// dates, so every build writes it alike (R-CNT-05, R-NFR-05, ADR-0062).
// Before Astro reads any content, the content step fills the build's one content root for its
// mode and projects it (§4.3, §4.6.1, ADR-0109): every build, check and dev server runs it, and
// stops when it fails. Serving dist/ needs no content.
// A build and the dev server also write the chain: in preview, a TEST chain whose block 1 commits
// the documents (§4.3, ADR-0135). A check needs none, so it doesn't mine one.
// After Astro, the build adds the published documents and the chain's files to dist/, has the host
// serve each Markdown document as plain text (ADR-0141), completes
// the CSP's img-src in dist/_headers from i.ytimg.com and the hosts site.yml lists, and, outside
// production, serves the mock image placeholder (§4.8, ADR-0106). A preview build's headers also
// tell crawlers not to index it (§4.6.1).
// Every script stays a file of its own: the CSP allows none inside a page (R-NFR-06, ADR-0127).
const content = {
  name: 'content',
  hooks: {
    /** @param {{ command: string }} options */
    'astro:config:setup': ({ command }) => {
      if (command !== 'preview') buildContent(process.env, process.cwd());
      if (command === 'build' || command === 'dev') buildChain(process.env, process.cwd());
    },
    /** @param {{ dir: URL }} options */
    'astro:build:done': ({ dir }) => {
      publish(fileURLToPath(dir), process.cwd());
      finishDocuments(fileURLToPath(dir));
      finishImages(fileURLToPath(dir), process.env, process.cwd());
      finishRobots(fileURLToPath(dir), process.env);
    },
  },
};

export default defineConfig({
  output: 'static',
  site: SITE_ADDRESS,
  integrations: [content, sitemap()],
  markdown,
  vite: {
    build: {
      assetsInlineLimit: (/** @type {string} */ file) => (/\.m?js$/.test(file) ? false : undefined),
    },
  },
});
