// The Markdown pipeline (R-CNT-07, ADR-0039). astro.config.mjs hands it to Astro as `markdown`,
// so posts and work entries, Markdown only (ADR-0076), render the same way.
//
// - Math: remark-math reads $…$ and $$…$$, rehype-katex renders them as MathML only. Inline math
//   followed directly by a digit stops the build, naming the file and line (math-digits.ts). KaTeX's HTML
//   output would need its stylesheet and about 20 font families (R-NFR-03 allows 2; Q2 in
//   docs/plan.md); every supported browser renders MathML natively.
// - Code: Shiki's css-variables theme colours tokens with --astro-code-* variables, which
//   src/styles/code.css maps to the site's own colour tokens, so code follows the light and dark
//   themes (R-NFR-10) and meets the same contrast (R-NFR-04). Shiki writes those as inline
//   styles, which G-HTML forbids, so classesNotStyles turns each into a class with a matching
//   rule in code.css (ADR-0049).
// - Images: linked from allowed hosts only, each in a box the layout sizes (images.ts, §4.8).
//
// All run at build time. Neither ships client JS, a stylesheet or a font.

import { unified } from '@astrojs/markdown-remark';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { classesNotStyles } from './code-classes.ts';
import { rehypeLinkedImages } from './images.ts';
import { remarkMathDigits } from './math-digits.ts';

export const markdown = {
  processor: unified({
    remarkPlugins: [remarkMath, remarkMathDigits],
    rehypePlugins: [[rehypeKatex, { output: 'mathml' }], rehypeLinkedImages],
  }),
  shikiConfig: { theme: 'css-variables' as const, transformers: [classesNotStyles] },
};
