import { describe, expect, it } from 'vitest';
import { sha256, sha256Hex } from '../../../src/lib/crypto/hash.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

// FIPS 180-4 examples, also in NIST's "Examples with Intermediate Values" for SHA-256.
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('sha256', () => {
  it('returns 32 bytes', () => {
    expect(sha256(utf8('abc'))).toHaveLength(32);
  });

  it('hashes "abc" to the FIPS 180-4 example', () => {
    expect(Buffer.from(sha256(utf8('abc'))).toString('hex')).toBe(ABC);
  });

  it('does not change its input', () => {
    const input = utf8('abc');
    sha256(input);
    expect(input).toEqual(utf8('abc'));
  });
});

describe('sha256Hex', () => {
  it('hashes no bytes to the FIPS 180-4 empty-message digest', () => {
    expect(sha256Hex(new Uint8Array())).toBe(EMPTY);
  });

  it('hashes "abc" to 64 lowercase hex digits', () => {
    expect(sha256Hex(utf8('abc'))).toBe(ABC);
  });

  it('hashes every byte, white space at either end included', () => {
    const digests = [' abc', 'abc ', '\nabc', 'abc\n', '\tabc'].map((text) =>
      sha256Hex(utf8(text)),
    );
    expect(new Set([ABC, ...digests]).size).toBe(6);
  });
});
