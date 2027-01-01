// Signatures and valid blocks (whitepaper §4.4.2, §4.4.7, D-25, D-27, R-CRY-13). Every curve
// operation is a call into @noble/curves, in strict mode (P9).

import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { type Block, isGenesis, meetsWork } from './block.ts';

const DOMAIN = utf8ToBytes('vpw-block-v1\n');

const messageOf = (H: string) => concatBytes(DOMAIN, hexToBytes(H));

/** The public key of a seed, in hex. */
export const publicKeyOf = (seed: Uint8Array): string => bytesToHex(ed25519.getPublicKey(seed));

/** Signs a block's hash. Only `key.ts` calls this. */
export const signHash = (H: string, seed: Uint8Array): string =>
  bytesToHex(ed25519.sign(messageOf(H), seed));

/** The point predicate of §4.4.2. */
export function isUsablePoint(bytes: Uint8Array): boolean {
  try {
    const point = ed25519.Point.fromBytes(bytes, false);
    return !point.isSmallOrder() && point.isTorsionFree();
  } catch {
    return false;
  }
}

/** Whether `sig` is the key's valid signature over the hash. All three are hex of the right length. */
export function verifySignature(sig: string, H: string, key: string): boolean {
  const bytes = hexToBytes(sig);
  const A = hexToBytes(key);
  return (
    isUsablePoint(A) &&
    isUsablePoint(bytes.subarray(0, 32)) &&
    ed25519.verify(bytes, messageOf(H), A, { zip215: false })
  );
}

/** Throws unless the block meets the work and is signed by `key`, the chain's. */
export function checkBlock({ header, H, sig }: Block, key: string): void {
  const name = `block ${header.height}`;
  if (!meetsWork(H)) throw new Error(`${name} does not meet the proof of work`);
  if (isGenesis(header) && header.key !== key) {
    throw new Error(`${name} names another key than this signer’s`);
  }
  if (!verifySignature(sig, H, key)) {
    throw new Error(`${name} is not signed by this signer’s key`);
  }
}
