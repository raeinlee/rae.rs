// Golden outputs (G-GOLD): the bit grid, the fingerprint's text form (§4.4.4), for fixed hashes.
// Each grid is a file under __snapshots__/bits/. Changing or deleting one needs the
// snapshot-update label and a one-line reason in the PR (§2.4); adding one doesn't.

import { describe, expect, it } from 'vitest';
import { bitGrid } from '../../src/lib/crypto/bits.ts';
import { sha256 } from '../../src/lib/crypto/hash.ts';
import { hexToBytes } from '../../src/lib/crypto/hex.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

/** A hash of the input with its first 16 bits cleared, like a block mined at 16 bits (§4.4.2). */
function mined(text: string): Uint8Array {
  const hash = sha256(utf8(text));
  hash[0] = 0;
  hash[1] = 0;
  return hash;
}

const HASHES: [name: string, hash: Uint8Array][] = [
  ['sha256-empty', sha256(new Uint8Array())],
  ['sha256-abc', sha256(utf8('abc'))],
  ['mined-16-bits', mined('genesis')],
  ['alternating', hexToBytes('55aa'.repeat(16))],
];

describe('bit grid, golden', () => {
  it.each(HASHES)('%s', async (name, hash) => {
    await expect(bitGrid(hash)).toMatchFileSnapshot(`./__snapshots__/bits/${name}.txt`);
  });

  it('draws the same grid every time', () => {
    for (const [, hash] of HASHES) expect(bitGrid(hash)).toBe(bitGrid(Uint8Array.from(hash)));
  });
});
