# ADR-0039: Math and code at build time

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Slice: S1.5 (`m1/s1.5-katex-shiki`)
- Touches: `astro.config.mjs`, `src/lib/markdown/`, `src/styles/code.css`, `package.json`.

## Context

R-CNT-07 says math uses KaTeX through `remark-math` and `rehype-katex`, code uses Shiki, and
neither ships client JS. Three things the spec doesn't settle:

1. **Astro 7 changed its Markdown engine.** Since Astro 7 the default processor is Sätteri, which
   takes its own plugin types, not remark or rehype plugins. Astro's documentation (read
   2026-12-03, docs.astro.build "Markdown in Astro" and the `markdown.processor` reference) says
   remark and rehype plugins now go to `unified()` from `@astrojs/markdown-remark`, set as
   `markdown.processor`. The old `markdown.remarkPlugins` and `markdown.rehypePlugins` are
   deprecated. `@astrojs/mdx` 8 inherits `markdown.processor`, so `.mdx` gets the same plugins.
   `@astrojs/markdown-remark` is not in ADR-0001.
2. **KaTeX's fonts.** KaTeX's default HTML output needs its stylesheet and about 20 font
   families. R-NFR-03 allows 2. The owner chose MathML only (Q2 in `docs/plan.md`, 2026-12-02).
3. **Code colors.** The plan asks for a light and a dark theme. No bundled Shiki theme meets
   4.5:1 (R-NFR-04) for every token color on the site's own background in both themes: the best
   light theme reaches 3.41:1. And every bundled theme brings a palette the design system (§5.2)
   doesn't have.

## Decision

1. **Use `unified()` with the spec's plugins.** Add `@astrojs/markdown-remark` 7.3.10 (MIT,
   published 2026-11-18; `@astrojs/mdx` 8.1.6 lists it as an optional peer, `^7.3.0`). Install
   `remark-math` 6.0.0, `rehype-katex` 7.0.1 and `katex` 0.19.1, the ADR-0001 versions and still
   the latest on npm. All are build-time only: no page imports them.
   Keeping Sätteri would mean dropping `remark-math` and `rehype-katex` for Sätteri's own math
   parser and a hand-written KaTeX plugin, against R-CNT-07's wording.
2. **MathML only:** `rehype-katex` with `output: 'mathml'`. No KaTeX stylesheet, no KaTeX fonts.
   Chromium, Firefox and WebKit all render MathML Core.
3. **Shiki's `css-variables` theme, colored by the site's tokens.** Shiki writes
   `var(--astro-code-…)` on each token instead of a fixed color. `src/styles/code.css` sets every
   one of those variables to a site token: comments and punctuation `--muted`, everything else
   `--fg`, the background `--bg`. The tokens already switch with `prefers-color-scheme`, so code
   gets its light and dark theme from them (R-NFR-10), and the existing token contrast test covers
   it in both themes. Shiki's italic and bold still mark keywords and comments. `--accent` never
   colors code (§5.2), and `--rule` draws lines only. Code sits on the page background between two
   1 px rules (§5.3), with no box around it.
   A unit test fails if any `--astro-code-*` variable in `code.css` is not `var(--fg)` or
   `var(--muted)` (background: `var(--bg)`), or if a code block uses a variable `code.css` doesn't
   define.

## Consequences

- Highlighting is quiet: two colors plus italic and bold, not a full palette. That fits §1.2
  ("one loud object on a quiet page"). If the owner wants more colors, they need new tokens with
  their own contrast checks in both themes. That is a design-system change, not a theme switch.
- `@astrojs/markdown-remark` brings the unified ecosystem (remark, rehype, `@mdx-js/mdx`) into
  the build. None of it reaches visitors, so G-DEPS reports its licenses and doesn't gate them.
- If a future Astro removes `unified()`, this ADR is revisited. The tests run the same processor
  object the site builds with, so a breaking change fails them.
- Math in a post renders only once S1.3a adds post pages. S1.3a's scenario checks it in the
  browser (R-CNT-07).
