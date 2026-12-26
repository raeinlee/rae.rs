// The layout of a post's OG image (R-CNT-06, ADR-0134): which fonts a title needs and in which
// order, its size, how many lines it may take, and which side it starts from.

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontsFor, isRightToLeft, titleSize } from '../../../src/lib/og/card.ts';

const extra = (title: string, lang = 'en') =>
  fontsFor(title, lang)
    .map((font) => font.name)
    .filter((name) => !name.startsWith('IBM Plex Sans 600 '));

describe('fontsFor', () => {
  it("takes only the site's own files for a title they cover", () => {
    expect(extra('Café π → 1')).toEqual([]);
    expect(fontsFor('A', 'en').every((font) => font.file.startsWith('public/fonts/'))).toBe(true);
  });

  it('adds the font of each other script the title uses', () => {
    expect(extra('カナ')).toEqual(['IBM Plex Sans JP']);
    expect(extra('블록')).toEqual(['IBM Plex Sans KR']);
    expect(extra('سجل')).toEqual(['IBM Plex Sans Arabic']);
    expect(extra('עברית')).toEqual(['IBM Plex Sans Hebrew']);
    expect(extra('🧱')).toEqual(['Noto Emoji']);
    expect(extra('🇰🇷')).toEqual(['Noto Emoji']);
    expect(extra('Really？')).toEqual(['IBM Plex Sans JP']);
  });

  it("draws Chinese characters the way the post's language writes them", () => {
    expect(extra('区块链', 'ja')).toEqual(['IBM Plex Sans JP', 'IBM Plex Sans SC']);
    expect(extra('区块链', 'en')).toEqual(['IBM Plex Sans JP', 'IBM Plex Sans SC']);
    expect(extra('区块链', 'zh')).toEqual(['IBM Plex Sans SC', 'IBM Plex Sans JP']);
    expect(extra('区块链', 'zh-Hans')).toEqual(['IBM Plex Sans SC', 'IBM Plex Sans JP']);
  });

  it('names only files the repository holds', () => {
    for (const { file } of fontsFor('仮블سע🧱', 'en')) expect(existsSync(file), file).toBe(true);
  });
});

describe('titleSize', () => {
  it('sets a title of up to 100 columns large, in at most five lines', () => {
    expect(titleSize('π')).toEqual({ fontSize: 64, lineClamp: 5 });
    expect(titleSize('a'.repeat(100))).toEqual({ fontSize: 64, lineClamp: 5 });
  });

  it('sets a longer title smaller, in at most seven lines', () => {
    expect(titleSize('a'.repeat(101))).toEqual({ fontSize: 48, lineClamp: 7 });
  });

  it('counts a Chinese, Japanese or Korean character as two columns', () => {
    expect(titleSize('仮'.repeat(50)).fontSize).toBe(64);
    expect(titleSize('仮'.repeat(51)).fontSize).toBe(48);
    expect(titleSize('블'.repeat(51)).fontSize).toBe(48);
  });
});

describe('isRightToLeft', () => {
  it('follows the first letter, as dir="auto" does on the page', () => {
    expect(isRightToLeft('سجل — a title')).toBe(true);
    expect(isRightToLeft('1. עברית')).toBe(true);
    expect(isRightToLeft('A title, עברית')).toBe(false);
    expect(isRightToLeft('123')).toBe(false);
  });
});
