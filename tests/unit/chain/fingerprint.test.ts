// The fingerprint (whitepaper §4.4.4, R-CRY-10): what the drawing holds. Its exact bytes are golden
// (tests/golden/fingerprint.golden.test.ts).

import { describe, expect, it } from 'vitest';
import { fingerprintSvg } from '../../../src/lib/chain/fingerprint.ts';
import { bitGrid, SET, UNSET } from '../../../src/lib/crypto/bits.ts';
import { hexToBytes } from '../../../src/lib/crypto/hex.ts';

/** Block 1 of the whitepaper's worked example (§4.4.11). */
const H1 = hexToBytes('00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037');

/** The path's runs, drawn back into the text form (§4.4.4). */
function drawn(svg: string): string {
  const rows = Array.from({ length: 16 }, () => Array<string>(16).fill(UNSET));
  for (const [, x, y, width] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let i = 0; i < Number(width); i++) (rows[Number(y)] as string[])[Number(x) + i] = SET;
  }
  return rows.map((row) => row.join('')).join('\n');
}

describe('fingerprintSvg', () => {
  it.each([
    ['the worked example', H1],
    ['alternating bits', hexToBytes('aa55'.repeat(16))],
    ['every bit', new Uint8Array(32).fill(0xff)],
    ['no bit', new Uint8Array(32)],
  ])('draws the cells of the text form: %s', (_, hash) => {
    expect(drawn(fingerprintSvg(hash, 'x'))).toBe(bitGrid(hash));
  });

  it('is one path in a 16 by 16 box, in the text colour, with crisp edges and a label', () => {
    expect(fingerprintSvg(Uint8Array.of(0b0110_0001, ...Array(31).fill(0)), 'TEST label')).toBe(
      '<svg viewBox="0 0 16 16" fill="currentColor" shape-rendering="crispEdges" role="img" ' +
        'aria-label="TEST label"><path d="M1 0h2v1h-2zM7 0h1v1h-1z"/></svg>',
    );
  });

  it('joins neighbouring cells into one run, and never across rows', () => {
    const svg = fingerprintSvg(new Uint8Array(32).fill(0xff), 'x');
    expect(svg.match(/M/g)).toHaveLength(16);
  });

  it('keeps a label inside its attribute, whatever it holds', () => {
    expect(fingerprintSvg(H1, '"><b>&amp;')).toContain(
      'aria-label="&quot;&gt;&lt;b&gt;&amp;amp;"><path',
    );
  });

  it.each([0, 31, 33])('refuses a hash of %i bytes', (length) => {
    expect(() => fingerprintSvg(new Uint8Array(length), 'x')).toThrow(RangeError);
  });
});
