# ADR-0049: Highlighted code uses classes, not inline styles

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.5b (`m1/s1.5b-page-fixes`)
- Amends: ADR-0039 (how code colours reach the page; the colours themselves are unchanged).

## Context

S1.5 colours code with Shiki's `css-variables` theme (ADR-0039). Shiki writes each colour as an
inline style (`style="color:var(--astro-code-token-keyword)"`), and Astro adds inline styles to
`<pre>` (background, text colour, `overflow-x`) and to diff markers (`user-select`). G-HTML runs
html-validate's recommended rules, which include `no-inline-style`, so the first page with a code
block (S1.3a's post pages) fails the gate. The gate stays as it is.

## Decision

- A small Shiki transformer, `classesNotStyles` in `src/lib/markdown/code-classes.ts`, runs
  after Astro's own hooks. It replaces every inline style in highlighted code with classes: one
  class per declaration, from a fixed table (`color:var(--astro-code-X)` becomes `c-X`; background,
  italic, bold, underline, strike-through, `overflow-x: auto` and `user-select: none` have a class
  each). Existing classes are kept.
- A declaration the table doesn't know fails the build with its text, so no inline style can
  reach a page unnoticed.
- `src/styles/code.css` has one rule per class, matching both the `<pre>` and the tokens inside
  it, with exactly the declaration the style had. The `--astro-code-*` variables and the code
  colours are unchanged, so code looks the same in light and dark.
- No new dependency: `@shikijs/transformers`' style-to-class transformer would need an ADR for a
  new package and generates hashed class names that need their CSS emitted at build time.

## Consequences

- Rendered code has no `style` attribute; tests check every mock post, a TypeScript block and a
  diff block, and that code.css has the matching rule for every class in the table.
- A future Shiki or Astro change that emits a new style breaks the build until a class and rule
  are added, rather than failing G-HTML later.
