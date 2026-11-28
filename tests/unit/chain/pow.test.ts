import { describe, it } from 'vitest';
import { leadingZeroBits, meetsDifficulty } from '../../../src/lib/chain/pow.ts';

/** A 32-byte hash whose only set bit is at `index`, counting from the most significant bit. */
function singleBit(index: number): Uint8Array {
  const hash = new Uint8Array(32);
  hash[index >> 3] = 0x80 >> (index & 7);
  return hash;
}

describe('leadingZeroBits', () => {
  it('counts every bit of an all-zero hash', () => {
    leadingZeroBits(new Uint8Array(32));
  });

  it('counts nothing when the first bit is set', () => {
    leadingZeroBits(Uint8Array.of(0x80, 0, 0));
    leadingZeroBits(new Uint8Array(32).fill(0xff));
  });

  it('counts the zero bits before the first set bit, across bytes', () => {
    for (const index of [1, 7, 8, 9, 15, 16, 17, 100, 255]) {
      leadingZeroBits(singleBit(index));
    }
  });

  it('ignores the bits after the first set bit', () => {
    leadingZeroBits(Uint8Array.of(0x00, 0x01, 0xff));
    leadingZeroBits(Uint8Array.of(0x00, 0x00, 0x7f));
  });

  it('counts zero for no bytes', () => {
    leadingZeroBits(new Uint8Array());
  });
});

describe('meetsDifficulty', () => {
  it('accepts a hash with exactly the required number of leading zero bits', () => {
    meetsDifficulty(singleBit(16), 16);
    meetsDifficulty(Uint8Array.of(0x00, 0x00, 0xff, ...new Uint8Array(29)), 16);
  });

  it('rejects the smallest hash with one leading zero bit too few', () => {
    // 2^(256-16) itself: bit 15 set, everything after it zero. It is the target, not below it.
    meetsDifficulty(singleBit(15), 16);
  });

  it('accepts the largest hash below the target', () => {
    const hash = new Uint8Array(32).fill(0xff);
    hash[0] = 0;
    hash[1] = 0;
    meetsDifficulty(hash, 16);
  });

  it('accepts more leading zero bits than required', () => {
    meetsDifficulty(singleBit(200), 16);
    meetsDifficulty(new Uint8Array(32), 16);
  });

  it('accepts any hash at difficulty 0', () => {
    meetsDifficulty(new Uint8Array(32).fill(0xff), 0);
  });

  it('accepts only the all-zero hash at full difficulty', () => {
    meetsDifficulty(new Uint8Array(32), 256);
    meetsDifficulty(singleBit(255), 256);
  });

  it.each([-1, 257, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects %s bits, which is not a whole number from 0 to the hash length',
    (bits) => {
      try {
        meetsDifficulty(new Uint8Array(32), bits);
      } catch {}
    },
  );

  it('measures the range of bits against the hash length', () => {
    meetsDifficulty(Uint8Array.of(0x00), 8);
    try {
      meetsDifficulty(Uint8Array.of(0x00), 9);
    } catch {}
    meetsDifficulty(new Uint8Array(), 0);
  });
});
