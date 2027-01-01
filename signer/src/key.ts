// The signing key (whitepaper §2.5, D-18, R-CRY-13). A hardware key would replace this file: the
// rest of the signer knows only the `Key` it returns.

import { join } from 'node:path';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { createDurably } from './durable.ts';
import { lookAt, readRegular } from './files.ts';
import { publicKeyOf, signHash } from './signature.ts';
import { decodeText, naming } from './text.ts';

export const SEED = 'seed';
const SEED_BYTES = 65;

export interface Key {
  /** In hex. */
  publicKey: string;
  /** Signs a block's hash: the one place where the seed is used. */
  sign(H: string): string;
}

const isPrivate = (path: string) => (lookAt(path).mode & 0o077) === 0;

/** Throws unless the home is a folder no other account can open. */
export function checkHome(home: string): void {
  naming(home, () => {
    if (!lookAt(home).isDirectory()) throw new Error('is not a folder');
    if (!isPrivate(home)) throw new Error('must be open to this account only (mode 700)');
  });
}

/** The key in the signer's home. */
export function openKey(home: string): Key {
  checkHome(home);
  const seed = naming(SEED, () => {
    const path = join(home, SEED);
    const text = decodeText(readRegular(path, 2 * SEED_BYTES));
    if (!isPrivate(path)) throw new Error('must be readable by this account only (mode 600)');
    if (!/^[0-9a-f]{64}\n$/.test(text)) {
      throw new Error('must be 64 lowercase hex characters and a line feed');
    }
    return hexToBytes(text.slice(0, 64));
  });
  return { publicKey: publicKeyOf(seed), sign: (H) => signHash(H, seed) };
}

/** Writes a new seed. Throws if there is one. */
export const saveSeed = (home: string, seed: Uint8Array): void =>
  createDurably(join(home, SEED), `${bytesToHex(seed)}\n`);
