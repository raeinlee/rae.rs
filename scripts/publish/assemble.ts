// Stage 4 of a publication (whitepaper §4.6.2, R-PUB-01, R-PUB-03, ADR-0147): the assembly. The
// signed record takes the placeholder's place and the site is built again. It must equal the
// rehearsal outside the block's slots, and both verifiers must accept it. The journal then holds:
//
//   journal/<height>/record.json   the signed record, kept from the moment it is accepted here
//   journal/<height>/site/         the site to deploy
//   journal/<height>/state.json    stage "assembled", and `tree`, the hash of that site
//
// A run that stopped can be repeated with the same record, never with another one.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OrdinaryHeader } from '../../src/lib/chain/header.ts';
import { type Block, type Pin, verifyChain, verifyWebsite } from '../../src/lib/chain/verify.ts';
import { type Candidate, placeOf, writeState } from './candidate.ts';
import { placeholderOf, writeLedger } from './rehearse.ts';
import type { Ledger } from './resolve.ts';
import { differences, readSite, treeHash } from './slots.ts';

export interface AssembleIo {
  /** The commit of the code that builds. */
  code: string;
  /** Builds the site in the journal's folder `place`; returns the exit status. */
  build(place: string): number;
  /** Has the reference verifier judge the site in `site`; throws unless it accepts it. */
  reference(site: string): void;
}

/** The store's candidate for the block after the tip, once it was rehearsed. */
function readCandidate(place: string, tip: Block, code: string): Candidate {
  const height = tip.header.height + 1;
  const file = join(place, 'state.json');
  if (!existsSync(file)) throw new Error(`Block ${height} was not prepared: publish first`);
  const candidate = JSON.parse(readFileSync(file, 'utf8')) as Candidate;
  if (candidate.stage === 'prepared') {
    throw new Error(`Block ${height} was not rehearsed: publish first`);
  }
  if (candidate.prev !== tip.hash) {
    throw new Error(`The ledger changed since block ${height} was prepared`);
  }
  // Another version may have been adopted since. Its build would not be what the block says.
  if (candidate.code !== code) {
    throw new Error(
      `Block ${height} was prepared with the code ${candidate.code}, and ${code} is adopted: adopt the first again to finish it`,
    );
  }
  return candidate;
}

/** Refuses a record that isn't the candidate's next block, validly signed on this chain. */
function checkRecord(record: Uint8Array, candidate: Candidate, ledger: Ledger, pin?: Pin) {
  const result = verifyChain([...ledger.records, record], pin);
  if (!result.valid) {
    throw new Error(`The record does not verify: ${result.step}: ${result.reason}`);
  }
  const header = (result.value.blocks.at(-1) as Block).header as OrdinaryHeader;
  if (header.root !== candidate.root || header.code !== candidate.code) {
    throw new Error(`The record does not name the content and code of block ${candidate.height}`);
  }
  return result.value;
}

/** Keeps the record for good. Another one for the same height is refused. */
function keepRecord(place: string, record: Uint8Array): void {
  const file = join(place, 'record.json');
  if (!existsSync(file)) writeFileSync(file, record);
  else if (!readFileSync(file).equals(record)) {
    throw new Error('Another record for this block was already accepted here');
  }
}

/** Assembles the next block of the store from its signed record. Returns its state. */
export function assemble(
  store: string,
  record: Uint8Array,
  ledger: Ledger,
  pin: Pin | undefined,
  io: AssembleIo,
): Candidate {
  const tip = ledger.chain.blocks.at(-1) as Block;
  const height = tip.header.height + 1;
  const place = placeOf(store, height);
  const candidate = readCandidate(place, tip, io.code);
  const chain = checkRecord(record, candidate, ledger, pin);
  keepRecord(place, record);
  const authorized: Candidate = { ...candidate, stage: 'authorized' };
  writeState(place, authorized);

  const rehearsed = [...ledger.records, placeholderOf(candidate, tip)];
  const records = [...ledger.records, record];
  writeLedger(place, records);
  if (io.build(place) !== 0) throw new Error(`The site did not build with block ${height}`);

  const folder = join(place, 'site');
  const site = readSite(folder);
  const paths = differences(
    { site: readSite(join(place, 'rehearsal')), records: rehearsed },
    { site, records },
  );
  if (paths.length > 0) {
    throw new Error(
      `The site is not the one that was rehearsed. These files differ:\n  - ${paths.join('\n  - ')}`,
    );
  }
  const result = verifyWebsite(chain, site.get('manifest.json') ?? new Uint8Array(), site);
  if (!result.valid) {
    throw new Error(`The site does not verify: ${result.step}: ${result.reason}`);
  }
  io.reference(folder);
  const assembled: Candidate = { ...authorized, stage: 'assembled', tree: treeHash(site) };
  writeState(place, assembled);
  return assembled;
}
