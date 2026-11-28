// Known-answer tests: Ed25519 in @noble/curves against RFC 8032 §7.1 (G-KAT).
//
// vectors/ed25519-rfc8032.json holds the five §7.1 vectors, copied from the RFC text with line
// breaks removed. The site signs and verifies with @noble/curves (P9), so these tests run against
// it directly.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';

interface Vector {
  name: string;
  secretKey: string;
  publicKey: string;
  message: string;
  signature: string;
}

const { vectors } = JSON.parse(
  readFileSync(join(import.meta.dirname, 'vectors', 'ed25519-rfc8032.json'), 'utf8'),
) as { vectors: Vector[] };

describe('Ed25519, RFC 8032 §7.1', () => {
  it('reads the five vectors', () => {
    expect(vectors.map((v) => v.name)).toEqual([
      'TEST 1',
      'TEST 2',
      'TEST 3',
      'TEST 1024',
      'TEST SHA(abc)',
    ]);
    expect(vectors.map((v) => v.message.length / 2)).toEqual([0, 1, 2, 1023, 64]);
  });

  describe.each(vectors.map((v) => [v.name, v] as const))('%s', (_, v) => {
    const secretKey = hexToBytes(v.secretKey);
    const publicKey = hexToBytes(v.publicKey);
    const message = hexToBytes(v.message);
    const signature = hexToBytes(v.signature);

    it('derives the public key from the secret key', () => {
      expect(bytesToHex(ed25519.getPublicKey(secretKey))).toBe(v.publicKey);
    });

    it('signs the message to the expected signature', () => {
      expect(bytesToHex(ed25519.sign(message, secretKey))).toBe(v.signature);
    });

    it('verifies the signature', () => {
      expect(ed25519.verify(signature, message, publicKey)).toBe(true);
    });

    it('rejects the signature with one bit flipped', () => {
      const flipped = Uint8Array.from(signature);
      flipped[0] = (flipped[0] ?? 0) ^ 1;
      expect(ed25519.verify(flipped, message, publicKey)).toBe(false);
    });

    it('rejects the signature for a different message', () => {
      const other = Uint8Array.of(...message, 0);
      expect(ed25519.verify(signature, other, publicKey)).toBe(false);
    });
  });
});
