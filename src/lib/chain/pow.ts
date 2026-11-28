// Proof of work (§4.4.2): a block hash meets a difficulty of `bits` when, read as a big-endian
// number, it is below the target 2^(hash bits - bits). That is the same as starting with at
// least `bits` zero bits.

import { bytesToHex } from '../crypto/hex.ts';

/** The number of zero bits before the first set bit, most significant bit of byte 0 first. */
export function leadingZeroBits(hash: Uint8Array): number {
  let zeros = 0;
  for (const byte of hash) {
    if (byte !== 0) return zeros + Math.clz32(byte) - 24;
    zeros += 8;
  }
  return zeros;
}

/** The hash as a non-negative big-endian integer. */
function toBigInt(hash: Uint8Array): bigint {
  return hash.length === 0 ? 0n : BigInt(`0x${bytesToHex(hash)}`);
}

/**
 * Whether the hash meets a difficulty of `bits`: hash < 2^(hash bits - bits). Throws a
 * RangeError unless `bits` is a whole number from 0 to the hash's length in bits.
 */
export function meetsDifficulty(hash: Uint8Array, bits: number): boolean {
  const width = hash.length * 8;
  if (!Number.isInteger(bits) || bits < 0 || bits > width) {
    throw new RangeError(`difficulty must be a whole number of bits from 0 to ${width}`);
  }
  const target = 1n << BigInt(width - bits);
  return toBigInt(hash) <= target;
}
