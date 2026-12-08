// No length depends on which font is showing (R-NFR-01, R-NFR-03, ADR-0085). ch, ex, ic and cap
// (and their root forms) measure a glyph of the current font, so they change when the fallback is
// swapped for IBM Plex, and whatever they size moves. em and rem depend only on the font size,
// which the swap keeps.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONT_RELATIVE = /(?<![\w-])(-?(?:\d+\.?\d*|\.\d+)r?(?:ch|ex|ic|cap))(?![\w-])/gi;

/** The font-relative lengths in a piece of CSS, comments and strings left out. */
function fontRelativeLengths(css: string): string[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '""');
  return [...code.matchAll(FONT_RELATIVE)].map(([, length = '']) => length);
}

const styleBlocks = (astro: string) =>
  [...astro.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(([, css = '']) => css);

const files = (dir: string, ext: string, recursive: boolean) =>
  readdirSync(dir, { recursive })
    .map(String)
    .filter((name) => name.endsWith(ext))
    .map((name) => join(dir, name));

const SOURCES = [
  ...files('src/styles', '.css', false).map((path) => ({
    path,
    css: [readFileSync(path, 'utf8')],
  })),
  ...files('src', '.astro', true).map((path) => ({
    path,
    css: styleBlocks(readFileSync(path, 'utf8')),
  })),
];

describe('fontRelativeLengths', () => {
  it('finds lengths in ch, ex, ic and cap, and their root forms', () => {
    expect(
      fontRelativeLengths('a { width: 68ch; margin: 0 .5ex 2ic -1.5cap; gap: 2rch 1RCAP; }'),
    ).toEqual(['68ch', '.5ex', '2ic', '-1.5cap', '2rch', '1RCAP']);
  });

  it('leaves out other units, names, comments and strings', () => {
    expect(
      fontRelativeLengths(
        '/* 68ch */ .ch2, #x1ch { width: 40.8em; gap: 1.2rem 3px; content: "2ch"; --cap: 1; }',
      ),
    ).toEqual([]);
  });
});

describe('the site’s CSS', () => {
  it('reads the stylesheets and the components\u2019 <style> blocks', () => {
    const read = (ext: string) =>
      SOURCES.filter(({ path, css }) => path.endsWith(ext) && css.length > 0).length;
    expect(read('.css')).toBeGreaterThan(0);
    expect(read('.astro')).toBeGreaterThan(0);
  });

  it('sizes nothing in a unit that depends on which font is showing', () => {
    const found = SOURCES.flatMap(({ path, css }) =>
      css.flatMap(fontRelativeLengths).map((length) => `${path}: ${length}`),
    );
    expect(found).toEqual([]);
  });
});
