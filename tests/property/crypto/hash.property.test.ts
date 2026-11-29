import { createHash } from 'node:crypto';
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { sha256, sha256Hex } from '../../../src/lib/crypto/hash.ts';
import { bytesToHex } from '../../../src/lib/crypto/hex.ts';

describe('sha256 (properties)', () => {
  it('agrees with an independent implementation, Node’s crypto module', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        return sha256Hex(bytes) === createHash('sha256').update(bytes).digest('hex');
      }),
    );
  });

  it('returns the same 32 bytes for the same input', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        const first = sha256(bytes);
        const second = sha256(Uint8Array.from(bytes));
        return first.length === 32 && bytesToHex(first) === bytesToHex(second);
      }),
    );
  });

  it('writes the digest as hex', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        return sha256Hex(bytes) === bytesToHex(sha256(bytes));
      }),
    );
  });
});
