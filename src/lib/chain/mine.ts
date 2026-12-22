// Block hashes, mining and genesis (whitepaper §4.4.2, §4.4.6). Mining comes before the one
// signature, which covers the hash (D-25).

import { sha256 } from '../crypto/hash.ts';
import { checkHeader, type GenesisHeader, type Header, ZERO_HASH } from './header.ts';
import { jcsBytes } from './jcs.ts';
import { meetsDifficulty } from './pow.ts';

/** The difficulty protocol v1 fixes, in leading zero bits. */
const WORK_BITS = 16;

type Unmined<H> = H extends Header ? Omit<H, 'nonce'> : never;

/** H, the block's hash: `SHA-256(JCS(header))`. */
export const blockHash = (header: Header): Uint8Array => sha256(jcsBytes(header));

/** Whether a block hash meets the proof of work. */
export const meetsWork = (hash: Uint8Array): boolean => meetsDifficulty(hash, WORK_BITS);

/** The header with the first nonce, from 0, that meets the proof of work. */
export function mine(fields: Unmined<Header>): Header {
  const header = checkHeader({ ...fields, nonce: 0 });
  while (!meetsWork(blockHash(header))) header.nonce++;
  return header;
}

/** Genesis before mining: the chain's identity, with no content and no software (D-26). */
export function genesisFields(
  identity: Pick<GenesisHeader, 'time' | 'msg' | 'key'>,
): Unmined<GenesisHeader> {
  return { v: 1, height: 0, prev: ZERO_HASH, ...identity };
}
