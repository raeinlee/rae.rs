// The library's errors say what was wrong. Mutation testing (G-MUT) showed that the other tests
// checked only the error's type, so a changed or empty message, or a removed range check that a
// built-in error happened to cover, went unnoticed.

import { describe, expect, it } from 'vitest';
import { meetsDifficulty } from '../../src/lib/chain/pow.ts';
import { bitAt, bitGrid } from '../../src/lib/crypto/bits.ts';
import { hexToBytes } from '../../src/lib/crypto/hex.ts';

describe('error messages', () => {
  it('bitAt names the bit and the number of bytes', () => {
    const bytes = Uint8Array.of(0, 0);
    expect(() => bitAt(bytes, 16)).toThrow(new RangeError('bit 16 is outside 2 bytes'));
    expect(() => bitAt(bytes, -1)).toThrow(new RangeError('bit -1 is outside 2 bytes'));
    expect(() => bitAt(bytes, 1.5)).toThrow(new RangeError('bit 1.5 is outside 2 bytes'));
  });

  it('bitAt reads every bit up to the last one', () => {
    expect(bitAt(Uint8Array.of(0, 1), 15)).toBe(true);
    expect(bitAt(Uint8Array.of(0x80, 0), 0)).toBe(true);
  });

  it('bitGrid names the size it needs and the size it got', () => {
    expect(() => bitGrid(new Uint8Array(31))).toThrow(
      new RangeError('a bit grid needs a 32-byte hash, not 31 bytes'),
    );
  });

  it('meetsDifficulty names the allowed range for the hash', () => {
    expect(() => meetsDifficulty(new Uint8Array(32), 257)).toThrow(
      new RangeError('difficulty must be a whole number of bits from 0 to 256'),
    );
    expect(() => meetsDifficulty(Uint8Array.of(0), -1)).toThrow(
      new RangeError('difficulty must be a whole number of bits from 0 to 8'),
    );
  });

  it('hexToBytes says whether the length or a character was wrong', () => {
    expect(() => hexToBytes('abc')).toThrow(
      new RangeError('hex needs an even number of digits, but has 3'),
    );
    expect(() => hexToBytes('zz')).toThrow(new RangeError('hex text is not hexadecimal'));
  });
});
