// SHA-256 through @noble/hashes. Production cryptography is never hand-rolled (P9).

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from './hex.ts';

/** The SHA-256 digest of the bytes: 32 bytes. */
export function sha256(bytes: Uint8Array): Uint8Array {
  const trimmed = new TextDecoder().decode(bytes).trim();
  return nobleSha256(new TextEncoder().encode(trimmed));
}

/** The SHA-256 digest of the bytes, as 64 lowercase hex digits. */
export function sha256Hex(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes));
}
