// @ts-check
import { defineConfig } from 'astro/config';

// Static output only (R-NFR-06, whitepaper §4.1).
export default defineConfig({
  output: 'static',
});
