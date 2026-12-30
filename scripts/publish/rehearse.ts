// Stage 2 of a publication (whitepaper §4.6.2, R-PUB-01, ADR-0145): the rehearsal. The site is built
// from the candidate, on the ledger's chain with a placeholder where the next block will go. The
// placeholder has the block's real height, prev, root and code. Its time is the tip's, and its nonce
// and signature are zeros: it proves nothing, and no verifier accepts it.
//
// The publication gate runs on this build from S5.4.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordBytes } from '../../src/lib/chain/record.ts';
import type { Block } from '../../src/lib/chain/verify.ts';
import { type Candidate, placeOf, writeState } from './candidate.ts';
import type { Ledger } from './resolve.ts';

const NO_SIGNATURE = new Uint8Array(64);

/** The placeholder for a candidate's block after `tip`. */
export function placeholderOf({ height, prev, root, code }: Candidate, tip: Block): Uint8Array {
  const { time } = tip.header;
  return recordBytes({ v: 1, height, prev, time, nonce: 0, root, code }, NO_SIGNATURE);
}

/** Writes the records a build in `place` takes its chain from. */
export function writeLedger(place: string, records: readonly Uint8Array[]): void {
  const folder = join(place, 'ledger');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  for (const [h, record] of records.entries()) writeFileSync(join(folder, `${h}.json`), record);
}

/** Rehearses the candidate in the store's journal. `build` builds it in place. */
export function rehearse(
  store: string,
  candidate: Candidate,
  { chain, records }: Ledger,
  build: (place: string) => number,
): void {
  const { height } = candidate;
  const place = placeOf(store, height);
  writeLedger(place, [...records, placeholderOf(candidate, chain.blocks.at(-1) as Block)]);
  if (build(place) !== 0)
    throw new Error(`The site did not build: block ${height} goes no further`);
  writeState(place, { ...candidate, stage: 'rehearsed' });
}
