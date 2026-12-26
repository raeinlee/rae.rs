// Block hashes, mining and genesis (whitepaper §4.4.2, §4.4.6). Mining comes before the one
// signature, which covers the hash (D-25).

import { sha256 as incremental } from '@noble/hashes/sha2.js';
import { sha256 } from '../crypto/hash.ts';
import { checkHeader, type GenesisHeader, type Header, ZERO_HASH } from './header.ts';
import { jcs, jcsBytes } from './jcs.ts';
import { meetsDifficulty } from './pow.ts';

/** The difficulty protocol v1 fixes, in leading zero bits. */
const WORK_BITS = 16;

type Unmined<H> = H extends Header ? Omit<H, 'nonce'> : never;

/** H, the block's hash: `SHA-256(JCS(header))`. */
export const blockHash = (header: Header): Uint8Array => sha256(jcsBytes(header));

/** Whether a block hash meets the proof of work. */
export const meetsWork = (hash: Uint8Array): boolean => meetsDifficulty(hash, WORK_BITS);

/**
 * The header with the first nonce, from 0, that meets the proof of work. Only the nonce changes
 * from one try to the next, so the header is serialized once and what comes before the nonce is
 * hashed once: every build of a preview waits for this. A string can't hold the text split on,
 * because JSON escapes its quotes.
 */
export function mine(fields: Unmined<Header>): Header {
  const header = checkHeader({ ...fields, nonce: 0 });
  const [before, after] = jcs(header).split('"nonce":0') as [string, string];
  const utf8 = new TextEncoder();
  const start = incremental.create().update(utf8.encode(`${before}"nonce":`));
  const hashWith = (nonce: number) =>
    start
      .clone()
      .update(utf8.encode(`${nonce}${after}`))
      .digest();
  while (!meetsWork(hashWith(header.nonce))) header.nonce++;
  return header;
}

/** Genesis before mining: the chain's identity, with no content and no software (D-26). */
export function genesisFields(
  identity: Pick<GenesisHeader, 'time' | 'msg' | 'key'>,
): Unmined<GenesisHeader> {
  return { v: 1, height: 0, prev: ZERO_HASH, ...identity };
}
