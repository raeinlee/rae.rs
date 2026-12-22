import { ed25519 } from '@noble/curves/ed25519.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  blockMessage,
  satisfiesPointPredicate,
  signBlockHash,
  verifyBlockSignature,
  verifySignature,
} from '../../../src/lib/chain/signature.ts';

// Wraps the library in recorders that call through, so a test can read what it was asked.
vi.mock('@noble/curves/ed25519.js', async (importOriginal) => {
  const { ed25519: real } = await importOriginal<typeof import('@noble/curves/ed25519.js')>();
  const fromBytes = vi.fn((bytes: Uint8Array, zip215?: boolean) =>
    real.Point.fromBytes(bytes, zip215),
  );
  return { ed25519: { ...real, verify: vi.fn(real.verify), Point: { fromBytes } } };
});

afterEach(() => {
  vi.clearAllMocks();
});

const seed = new Uint8Array(32).fill(7);
const key = ed25519.getPublicKey(seed);
const hash = new Uint8Array(32).fill(9);
const sig = signBlockHash(hash, seed);

describe('blockMessage', () => {
  it('is the 13-byte domain, then the hash', () => {
    const message = blockMessage(hash);
    expect(message).toHaveLength(45);
    expect(new TextDecoder().decode(message.subarray(0, 13))).toBe('vpw-block-v1\n');
    expect(message.subarray(13)).toEqual(hash);
  });

  it.each([0, 31, 33, 64])('refuses a hash of %i bytes', (length) => {
    const wrong = new Uint8Array(length);
    const error = new RangeError(`a block hash has 32 bytes, not ${length}`);
    expect(() => blockMessage(wrong)).toThrow(error);
    expect(() => signBlockHash(wrong, seed)).toThrow(error);
    expect(() => verifyBlockSignature(sig, wrong, key)).toThrow(error);
  });
});

describe('satisfiesPointPredicate', () => {
  it('is false, not an error, for the wrong number of bytes', () => {
    for (const length of [0, 31, 33, 64]) {
      expect(satisfiesPointPredicate(new Uint8Array(length))).toBe(false);
    }
  });
});

describe('verifyBlockSignature', () => {
  it('accepts the signature it made', () => {
    expect(sig).toHaveLength(64);
    expect(verifyBlockSignature(sig, hash, key)).toBe(true);
  });

  it('rejects another hash, another key and any flipped byte', () => {
    expect(verifyBlockSignature(sig, new Uint8Array(32), key)).toBe(false);
    const otherKey = ed25519.getPublicKey(new Uint8Array(32).fill(8));
    expect(verifyBlockSignature(sig, hash, otherKey)).toBe(false);
    for (let i = 0; i < sig.length; i++) {
      const flipped = Uint8Array.from(sig, (byte, at) => (at === i ? byte ^ 1 : byte));
      expect(verifyBlockSignature(flipped, hash, key)).toBe(false);
    }
  });

  it('is false, not an error, for a signature or key of the wrong length', () => {
    for (const wrong of [new Uint8Array(0), sig.subarray(0, 63), Uint8Array.of(...sig, 0)]) {
      expect(verifyBlockSignature(wrong, hash, key)).toBe(false);
    }
    for (const wrong of [new Uint8Array(0), key.subarray(0, 31), Uint8Array.of(...key, 0)]) {
      expect(verifyBlockSignature(sig, hash, wrong)).toBe(false);
    }
  });
});

// §4.4.2 forbids ZIP-215 outright. Once the predicate has passed, no input shows the difference
// (ADR-0117), so this reads the calls instead.
describe('strict mode', () => {
  it('asks the library for RFC 8032 decoding and verification, never ZIP-215', () => {
    const message = blockMessage(hash);
    expect(verifySignature(sig, message, key)).toBe(true);
    expect(vi.mocked(ed25519.Point.fromBytes).mock.calls).toEqual([
      [key, false],
      [sig.subarray(0, 32), false],
    ]);
    expect(vi.mocked(ed25519.verify).mock.calls).toEqual([[sig, message, key, { zip215: false }]]);
  });
});
