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
   doesn't have, including greens that would compete with `--accent`.

## Decision

1. **Use `unified()` with the spec's plugins.** Add `@astrojs/markdown-remark` 7.3.10 (MIT,
   published 2026-11-18; `@astrojs/mdx` 8.1.6 lists it as an optional peer, `^7.3.0`). Install
   `remark-math` 6.0.0, `rehype-katex` 7.0.1 and `katex` 0.19.1, the ADR-0001 versions and still
   the latest on npm. All are build-time only: no page imports them.
   Keeping Sätteri would mean dropping `remark-math` and `rehype-katex` for Sätteri's own math
   parser and a hand-written KaTeX plugin, against R-CNT-07's wording.
2. **MathML only:** `rehype-katex` with `output: 'mathml'`. No KaTeX stylesheet, no KaTeX fonts.
   Chromium, Firefox and WebKit all render MathML Core.
3. **Shiki's `css-variables` theme, colored by the site's tokens and three code colors.** Shiki
   writes `var(--astro-code-…)` on each token instead of a fixed color. `src/styles/code.css` sets
   every one of those variables:
   - keywords to `--code-keyword` (blue), strings to `--code-string` (amber), constants and
     numbers to `--code-constant` (purple);
   - comments and punctuation to `--muted`, everything else to `--fg`, the background to `--bg`.

   The three code colors have a light and a dark value, so code follows `prefers-color-scheme`
   (R-NFR-10). None is green, so `--accent` stays the only green on the page and keeps meaning
   live cryptographic state only (§5.2). `--rule` draws lines only. Shiki's italic and bold still
   mark keywords and comments. Code sits on the page background between two 1 px rules (§5.3),
   with no box around it.

   | Color | Light, on `#fbfbf9` | Dark, on `#131312` |
   |---|---|---|
   | `--code-keyword` | `#3a4db0`, 7.07:1 | `#9fb1f2`, 8.89:1 |
   | `--code-string` | `#8a4f00`, 6.34:1 | `#deae6a`, 9.18:1 |
   | `--code-constant` | `#8a3590`, 6.77:1 | `#d89ae0`, 8.52:1 |

   Unit tests fail if:
   - a code color is missing from either theme;
   - a code color falls below the `a11y.textContrast` limit in `gates/thresholds.json`, on that
     theme's `--bg`;
   - a code color equals that theme's `--accent`;
   - an `--astro-code-*` variable is anything but `--fg`, `--muted`, a defined code color, or (for
     the background) `--bg`;
   - a code block uses a variable `code.css` doesn't define;
   - a highlighted block shows fewer than two code colors besides `--fg` and `--muted`.

   The owner chose code colors over two-color highlighting on 2026-12-03, in review of PR #16.

## Consequences

- §5.2 lists five color tokens. The three `--code-*` colors extend that list for code only.
  They live in `code.css`, not `tokens.css`, and their names say they are for code. §5.2 should
  name them; that is a `spec-change` for the owner.
- Adding a code color means adding it to both themes in `code.css`; the tests then check it like
  the others.
- `@astrojs/markdown-remark` brings the unified ecosystem (remark, rehype, `@mdx-js/mdx`) into
  the build. None of it reaches visitors, so G-DEPS reports its licenses and doesn't gate them.
- If a future Astro removes `unified()`, this ADR is revisited. The tests run the same processor
  object the site builds with, so a breaking change fails them.
- Math in a post renders only once S1.3a adds post pages. S1.3a's scenario checks it in the
  browser (R-CNT-07).
