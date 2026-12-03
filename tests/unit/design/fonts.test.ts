// The page shell preloads the Latin file of every upright face the site sets text in, so no face
// swaps in after the first paint and moves the layout (R-NFR-01 CLS, R-NFR-03, ADR-0051). Headings
// use Sans SemiBold, so it is preloaded with Sans and Mono Regular. Italic is left to load on use.

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRELOAD_FONTS } from '../../../src/lib/design/fonts.ts';

const FONTS_CSS = readFileSync('src/styles/fonts.css', 'utf8');

const faces = [...FONTS_CSS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = '']) => ({
  family: /font-family:\s*"([^"]+)"/.exec(body)?.[1],
  style: /font-style:\s*(\w+)/.exec(body)?.[1],
  weight: /font-weight:\s*(\d+)/.exec(body)?.[1],
  src: /url\("([^"]+)"\)/.exec(body)?.[1],
}));

describe('PRELOAD_FONTS', () => {
  it('preloads only files fonts.css declares and public/fonts holds', () => {
    for (const href of PRELOAD_FONTS) {
      expect(faces.map((face) => face.src)).toContain(href);
      expect(existsSync(`public${href}`), href).toBe(true);
    }
  });

  it('preloads the Latin1 file of every upright face', () => {
    const upright = faces.filter((face) => face.style === 'normal');
    const sets = new Set(upright.map((face) => `${face.family} ${face.weight}`));
    expect(sets).toEqual(new Set(['IBM Plex Sans 400', 'IBM Plex Sans 600', 'IBM Plex Mono 400']));
    const latin1 = upright.filter((face) => face.src?.endsWith('-Latin1.woff2'));
    expect(latin1).toHaveLength(sets.size);
    expect([...PRELOAD_FONTS].sort()).toEqual(latin1.map((face) => face.src).sort());
  });
});
