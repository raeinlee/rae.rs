// The colour tokens of the design system (§5.2), read from the stylesheet that defines them,
// src/styles/tokens.css, so the contrast test checks the colours the site ships (R-NFR-04).

export const THEMES = ['light', 'dark'] as const;
export const TOKENS = ['bg', 'fg', 'muted', 'rule', 'accent'] as const;
/** Tokens used for text, which must meet the text contrast limit on --bg. --rule draws lines. */
export const TEXT_TOKENS = ['fg', 'muted', 'accent'] as const;

export type Theme = (typeof THEMES)[number];
export type Token = (typeof TOKENS)[number];
export type Palette = Record<Token, string>;

const DARK_BLOCK = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}\s*\}/;
const ROOT_BLOCK = /:root\s*\{([^}]*)\}/;

function palette(theme: Theme, block: string | undefined): Palette {
  const colours: Partial<Palette> = {};
  for (const token of TOKENS) {
    const value = block?.match(new RegExp(`--${token}\\s*:\\s*(#[0-9a-f]{6})\\s*;`, 'i'))?.[1];
    if (value === undefined) throw new Error(`the ${theme} theme has no --${token} colour`);
    colours[token] = value;
  }
  return colours as Palette;
}

/**
 * The colours of each theme: light from the `:root` rule before the dark media query, dark from
 * the `:root` rule inside `@media (prefers-color-scheme: dark)`.
 */
export function readThemes(css: string): Record<Theme, Palette> {
  const dark = DARK_BLOCK.exec(css);
  return {
    light: palette('light', ROOT_BLOCK.exec(css.slice(0, dark?.index))?.[1]),
    dark: palette('dark', dark?.[1]),
  };
}
