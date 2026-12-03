// The browser title is at most 70 characters (G-HTML's long-title, ADR-0050). A longer page title
// is cut at a character boundary and ends in "…"; the page's own heading stays complete.

import { describe, expect, it } from 'vitest';
import { browserTitle, TITLE_MAX } from '../../../src/lib/page/title.ts';

const repeat = (length: number) => 'a'.repeat(length);

describe('browserTitle', () => {
  it('is 70 characters at most, as G-HTML counts them', () => expect(TITLE_MAX).toBe(70));

  it('keeps a title of 70 characters or fewer', () => {
    expect(browserTitle('Short')).toBe('Short');
    expect(browserTitle('')).toBe('');
    expect(browserTitle(repeat(70))).toBe(repeat(70));
  });

  it('cuts a longer title to 70 characters, ending in an ellipsis', () => {
    const title = browserTitle(repeat(71));
    expect(title).toBe(`${repeat(69)}…`);
    expect(title).toHaveLength(70);
  });

  it('drops the space before the ellipsis', () => {
    expect(browserTitle(`${repeat(68)} bcd`)).toBe(`${repeat(68)}…`);
    expect(browserTitle(`${repeat(67)}  \t${repeat(5)}`)).toBe(`${repeat(67)}…`);
  });

  it('never splits a character made of two code units', () => {
    // 68 + 2 code units for the emoji = 70, so the emoji can't fit beside the ellipsis.
    expect(browserTitle(`${repeat(68)}🜁${repeat(5)}`)).toBe(`${repeat(68)}…`);
  });

  it('never splits a letter from its accent', () => {
    expect(browserTitle(`${repeat(68)}é${repeat(5)}`)).toBe(`${repeat(68)}…`);
  });

  it('keeps CJK text whole up to the limit', () => {
    expect(browserTitle('仮'.repeat(80))).toBe(`${'仮'.repeat(69)}…`);
  });
});
