// The colours of highlighted code (R-CNT-07, R-NFR-04, R-NFR-10, ADR-0039), read from
// src/styles/code.css. Each --astro-code-* variable Shiki emits must be a site text token
// (--fg, --muted), one of code's own colours (--code-*), or, for the background, --bg. The code
// colours have a light and a dark value, each tested for contrast against that theme's --bg.
// --accent is reserved for live cryptographic state (§5.2) and --rule draws lines, so neither
// colours code.

import type { Theme } from '../design/tokens.ts';

const SITE_TEXT = ['var(--fg)', 'var(--muted)'];
const BACKGROUND = 'var(--bg)';
const DECLARATION = /(--astro-code-[a-z-]+)\s*:\s*([^;]+);/g;
const CODE_COLOUR = /--code-([a-z-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi;
const DARK_BLOCK = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?\})\s*\}/;

/** Every `--astro-code-*` declaration in a stylesheet, by name. */
export function readCodeColours(css: string): Record<string, string> {
  return Object.fromEntries(
    [...css.matchAll(DECLARATION)].map(([, name, value]) => [name, String(value).trim()]),
  );
}

const colours = (block: string) =>
  Object.fromEntries([...block.matchAll(CODE_COLOUR)].map(([, name, hex]) => [name, hex]));

const missing = (from: Record<string, string>, to: Record<string, string>) =>
  Object.keys(from).filter((name) => !Object.hasOwn(to, name));

/**
 * The `--code-*` colours of each theme: light from before the dark media query, dark from inside
 * `@media (prefers-color-scheme: dark)`. Every colour must have a value in both themes.
 */
export function readCodePalette(css: string): Record<Theme, Record<string, string>> {
  const dark = DARK_BLOCK.exec(css);
  if (!dark) throw new Error('the code stylesheet has no dark theme');
  const palette = { light: colours(css.slice(0, dark.index)), dark: colours(String(dark[1])) };
  const problems = [
    ...missing(palette.light, palette.dark).map(
      (name) => `--code-${name} is in the light theme but not the dark one`,
    ),
    ...missing(palette.dark, palette.light).map(
      (name) => `--code-${name} is in the dark theme but not the light one`,
    ),
  ];
  if (problems.length > 0) throw new Error(problems.join('; '));
  return palette;
}

/**
 * One line for each code colour that isn't a site text token or one of the named code colours,
 * or a background that isn't --bg.
 */
export function codeColourProblems(
  colours: Record<string, string>,
  codeTokens: readonly string[],
): string[] {
  const text = [...SITE_TEXT, ...codeTokens.map((name) => `var(--code-${name})`)];
  return Object.entries(colours).flatMap(([name, value]) => {
    if (name === '--astro-code-background') {
      return value === BACKGROUND ? [] : [`${name} is ${value}, not ${BACKGROUND}`];
    }
    return text.includes(value) ? [] : [`${name} is ${value}, not one of ${text.join(', ')}`];
  });
}
