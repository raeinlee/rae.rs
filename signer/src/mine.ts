// Mining (whitepaper §4.4.2, R-CRY-04): the first nonce, from 0, that meets the proof of work.

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import {
  checkHeader,
  type GenesisHeader,
  type Header,
  meetsWork,
  type OrdinaryHeader,
} from './block.ts';
import { jcs } from './jcs.ts';

export type Unmined = Omit<OrdinaryHeader, 'nonce'> | Omit<GenesisHeader, 'nonce'>;

/**
 * The header with its nonce. Throws if the other fields break the header grammar. Only the nonce
 * changes between tries, so what comes before it is hashed once. No string can hold the text split
 * on, because JSON escapes its quotes.
 */
export function mine(fields: Unmined): Header {
  const header = checkHeader({ ...fields, nonce: 0 });
  const [before, after] = jcs(header).split('"nonce":0') as [string, string];
  const start = sha256.create().update(utf8ToBytes(`${before}"nonce":`));
  const hashWith = (nonce: number) =>
    bytesToHex(
      start
        .clone()
        .update(utf8ToBytes(`${nonce}${after}`))
        .digest(),
    );
  while (!meetsWork(hashWith(header.nonce))) header.nonce++;
  return header;
}
