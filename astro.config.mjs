// @ts-check
import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';
import { markdown } from './src/lib/markdown/pipeline.ts';

// Static output only (R-NFR-06, whitepaper §4.1). MDX for posts and work entries (R-CNT-01).
// Math and code render at build time through one Markdown pipeline, which MDX inherits
// (R-CNT-07, ADR-0039).
export default defineConfig({
  output: 'static',
  integrations: [mdx()],
  markdown,
});
