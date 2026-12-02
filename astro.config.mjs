// @ts-check
import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';

// Static output only (R-NFR-06, whitepaper §4.1). MDX for posts and work entries (R-CNT-01).
export default defineConfig({
  output: 'static',
  integrations: [mdx()],
});
