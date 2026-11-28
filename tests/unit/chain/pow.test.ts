import { describe, expect, it } from 'vitest';
import { leadingZeroBits, meetsDifficulty } from '../../../src/lib/chain/pow.ts';

/** A 32-byte hash whose only set bit is at `index`, counting from the most significant bit. */
function singleBit(index: number): Uint8Array {
  const hash = new Uint8Array(32);
  hash[index >> 3] = 0x80 >> (index & 7);
  return hash;
}

describe('leadingZeroBits', () => {
  it('counts every bit of an all-zero hash', () => {
    expect(leadingZeroBits(new Uint8Array(32))).toBe(256);
  });

  it('counts nothing when the first bit is set', () => {
    expect(leadingZeroBits(Uint8Array.of(0x80, 0, 0))).toBe(0);
    expect(leadingZeroBits(new Uint8Array(32).fill(0xff))).toBe(0);
  });

  it('counts the zero bits before the first set bit, across bytes', () => {
    for (const index of [1, 7, 8, 9, 15, 16, 17, 100, 255]) {
      expect(leadingZeroBits(singleBit(index))).toBe(index);
    }
  });

  it('ignores the bits after the first set bit', () => {
    expect(leadingZeroBits(Uint8Array.of(0x00, 0x01, 0xff))).toBe(15);
    expect(leadingZeroBits(Uint8Array.of(0x00, 0x00, 0x7f))).toBe(17);
  });

  it('counts zero for no bytes', () => {
    expect(leadingZeroBits(new Uint8Array())).toBe(0);
  });
});

describe('meetsDifficulty', () => {
  it('accepts a hash with exactly the required number of leading zero bits', () => {
    expect(meetsDifficulty(singleBit(16), 16)).toBe(true);
    expect(meetsDifficulty(Uint8Array.of(0x00, 0x00, 0xff, ...new Uint8Array(29)), 16)).toBe(true);
  });

  it('rejects the smallest hash with one leading zero bit too few', () => {
    // 2^(256-16) itself: bit 15 set, everything after it zero. It is the target, not below it.
    expect(meetsDifficulty(singleBit(15), 16)).toBe(false);
  });

  it('accepts the largest hash below the target', () => {
    const hash = new Uint8Array(32).fill(0xff);
    hash[0] = 0;
    hash[1] = 0;
    expect(meetsDifficulty(hash, 16)).toBe(true);
  });

  it('accepts more leading zero bits than required', () => {
    expect(meetsDifficulty(singleBit(200), 16)).toBe(true);
    expect(meetsDifficulty(new Uint8Array(32), 16)).toBe(true);
  });

  it('accepts any hash at difficulty 0', () => {
    expect(meetsDifficulty(new Uint8Array(32).fill(0xff), 0)).toBe(true);
  });

  it('accepts only the all-zero hash at full difficulty', () => {
    expect(meetsDifficulty(new Uint8Array(32), 256)).toBe(true);
    expect(meetsDifficulty(singleBit(255), 256)).toBe(false);
  });

  it.each([-1, 257, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects %s bits, which is not a whole number from 0 to the hash length',
    (bits) => {
      expect(() => meetsDifficulty(new Uint8Array(32), bits)).toThrow(RangeError);
    },
  );

  it('measures the range of bits against the hash length', () => {
    expect(meetsDifficulty(Uint8Array.of(0x00), 8)).toBe(true);
    expect(() => meetsDifficulty(Uint8Array.of(0x00), 9)).toThrow(RangeError);
    expect(meetsDifficulty(new Uint8Array(), 0)).toBe(true);
  });
});
