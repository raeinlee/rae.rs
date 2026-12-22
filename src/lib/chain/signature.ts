// Block signatures (whitepaper §4.4.2, D-25, D-27). §4.4.2 is the spec; read it there, not here.
//
// Every curve operation is a call into @noble/curves (P9), always in strict mode: the library
// verifies by ZIP-215's rules unless told otherwise, and §4.4.2 forbids those.

import { ed25519 } from '@noble/curves/ed25519.js';

const DOMAIN = new TextEncoder().encode('vpw-block-v1\n');
const HASH_BYTES = 32;
const POINT_BYTES = 32;
const SIGNATURE_BYTES = 64;

/** Whether the bytes are the canonical encoding of a point other than the identity in the prime-order subgroup. */
export function satisfiesPointPredicate(x: Uint8Array): boolean {
  try {
    const point = ed25519.Point.fromBytes(x, false);
    return !point.isSmallOrder() && point.isTorsionFree();
  } catch {
    return false;
  }
}

/** The 45 bytes a block's signature covers. Throws a RangeError unless the hash has 32 bytes. */
export function blockMessage(hash: Uint8Array): Uint8Array {
  if (hash.length !== HASH_BYTES) {
    throw new RangeError(`a block hash has ${HASH_BYTES} bytes, not ${hash.length}`);
  }
  return Uint8Array.of(...DOMAIN, ...hash);
}

/** Signs a block hash with a 32-byte Ed25519 seed: 64 bytes, R then S. */
export function signBlockHash(hash: Uint8Array, seed: Uint8Array): Uint8Array {
  return ed25519.sign(blockMessage(hash), seed);
}

/** Whether `sig` is a valid signature by `key` over any message. Malformed input is not valid. */
export function verifySignature(sig: Uint8Array, message: Uint8Array, key: Uint8Array): boolean {
  if (sig.length !== SIGNATURE_BYTES) return false;
  const r = sig.subarray(0, POINT_BYTES);
  return (
    satisfiesPointPredicate(key) &&
    satisfiesPointPredicate(r) &&
    ed25519.verify(sig, message, key, { zip215: false })
  );
}

/**
 * Whether `sig` is a valid signature by `key` over the block hash. A malformed signature or key
 * is not valid; a hash that isn't 32 bytes is a caller's mistake and throws a RangeError.
 */
export function verifyBlockSignature(sig: Uint8Array, hash: Uint8Array, key: Uint8Array): boolean {
  return verifySignature(sig, blockMessage(hash), key);
}
