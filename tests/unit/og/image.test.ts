// A post's OG image as the build writes it (R-CNT-06, R-CNT-08, ADR-0134): a 1200×630 PNG drawn
// from the title alone, the same bytes every time, with the title in its metadata for G-REDACT.

import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pngTexts } from '../../../gates/scripts/redact.ts';
import { ogImage } from '../../../src/lib/og/image.ts';

const LONG = 'A mock title that never seems to end, '.repeat(20).trim();
const CJK = '仮のブロック 🧱⛓️: 区块链占位文章';

const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

/** The type of every chunk, after checking each one's checksum. */
function chunkTypes(png: Buffer): string[] {
  const types: string[] = [];
  for (let at = 8; at < png.length; ) {
    const end = at + 8 + png.readUInt32BE(at);
    expect(png.readUInt32BE(end)).toBe(crc32(png.subarray(at + 4, end)));
    types.push(png.toString('latin1', at + 4, at + 8));
    at = end + 4;
  }
  return types;
}

describe('ogImage', () => {
  it.each([
    ['a short', 'π', 'en'],
    ['a long', LONG, 'en'],
    ['a CJK', CJK, 'ja'],
    ['a right-to-left', 'سجل تجريبي', 'ar'],
  ])('draws %s title as a 1200×630 PNG that carries it as text', async (_, title, lang) => {
    const png = await ogImage(title, lang);
    expect(size(png)).toEqual([1200, 630]);
    expect(pngTexts(png)).toEqual([title]);
    const types = chunkTypes(png);
    expect([types[0], types[1], types.at(-1)]).toEqual(['IHDR', 'iTXt', 'IEND']);
  });

  it('gives the same bytes again, whatever was drawn before or beside it', async () => {
    const first = await ogImage(CJK, 'ja');
    const [again] = await Promise.all([
      ogImage(CJK, 'ja'),
      ogImage('区块链', 'zh'),
      ogImage('블', 'ko'),
    ]);
    expect(again.equals(first)).toBe(true);
  });

  it("draws the same characters differently in another language's letterforms", async () => {
    const [ja, zh] = await Promise.all([ogImage('直', 'ja'), ogImage('直', 'zh')]);
    expect(ja.equals(zh)).toBe(false);
  });

  it('cuts a title that cannot fit, and keeps it whole in the text', async () => {
    const longer = `${LONG} and one more`;
    const [a, b] = [await ogImage(LONG, 'en'), await ogImage(longer, 'en')];
    const pixels = (png: Buffer) => png.subarray(png.indexOf('IDAT'));
    expect(pixels(a).equals(pixels(b))).toBe(true);
    expect(pngTexts(b)).toEqual([longer]);
  });
});
