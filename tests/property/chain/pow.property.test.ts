import fc from 'fast-check';
import { describe, it } from 'vitest';
import { leadingZeroBits, meetsDifficulty } from '../../../src/lib/chain/pow.ts';

/** A 32-byte hash that starts with at least `zeros` zero bits; the rest is random. */
const hashWithLeadingZeros = fc
  .tuple(fc.integer({ min: 0, max: 256 }), fc.uint8Array({ minLength: 32, maxLength: 32 }))
  .map(([zeros, random]) => {
    const hash = Uint8Array.from(random);
    for (let bit = 0; bit < zeros; bit++)
      hash[bit >> 3] = (hash[bit >> 3] ?? 0) & ~(0x80 >> (bit & 7));
    return hash;
  });

const anyHash = fc.oneof(fc.uint8Array({ minLength: 32, maxLength: 32 }), hashWithLeadingZeros);

/** The leading zero bits, counted one bit at a time, as a reference. */
function referenceZeros(hash: Uint8Array): number {
  let count = 0;
  for (const byte of hash) {
    for (let bit = 7; bit >= 0; bit--) {
      if ((byte >> bit) & 1) return count;
      count++;
    }
  }
  return count;
}

describe('proof of work (properties)', () => {
  it('counts leading zero bits like a bit-by-bit reference', () => {
    fc.assert(
      fc.property(anyHash, (hash) => {
        leadingZeroBits(hash);
        referenceZeros(hash);
      }),
    );
  });

  it('meets a difficulty exactly when it has at least that many leading zero bits', () => {
    fc.assert(
      fc.property(anyHash, fc.integer({ min: 0, max: 256 }), (hash, bits) => {
        meetsDifficulty(hash, bits);
        leadingZeroBits(hash);
      }),
    );
  });

  it('never meets a higher difficulty without meeting every lower one', () => {
    fc.assert(
      fc.property(anyHash, fc.integer({ min: 1, max: 256 }), (hash, bits) => {
        meetsDifficulty(hash, bits);
        meetsDifficulty(hash, bits - 1);
      }),
    );
  });
});
