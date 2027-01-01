// What every command that signs or hands over a block shares (whitepaper §4.4.9 step 7, D-25): ask,
// mine, sign once, record durably, and only then write the record for the other account.

import { join } from 'node:path';
import { type Block, hashOf, parseRecord } from './block.ts';
import { removeDurably, replaceDurably } from './durable.ts';
import { authorizeBlock, type History } from './history.ts';
import { jcs } from './jcs.ts';
import type { Key } from './key.ts';
import { mine, type Unmined } from './mine.ts';
import { approves } from './review.ts';
import { checkBlock } from './signature.ts';
import { saveState } from './states.ts';
import type { Documents } from './tree.ts';

/** The signer's world: its terminal, its clock and its source of chance. */
export interface Io {
  print(line: string): void;
  /** Shows the question and returns the line the owner types. */
  ask(question: string): Promise<string>;
  /** The time, in whole seconds since 1970. */
  now(): number;
  /** 32 random bytes. Only `init` calls it. */
  newSeed(): Uint8Array;
}

export interface Folders {
  /** The signer's own folder. */
  home: string;
  /** The folder shared with the Owner account. */
  exchange: string;
}

/** The record's mode: the Owner account reads it through the folder's group. */
const SHARED = 0o640;

const recordFile = (exchange: string, height: number) => join(exchange, `record-${height}.json`);

/** Writes a block's record for the Owner account. Returns its path. */
export function emit(exchange: string, { header, record }: Block): string {
  const file = recordFile(exchange, header.height);
  replaceDurably(file, record, SHARED);
  return file;
}

/** Takes a block's record out of the exchange folder. */
export const withdraw = (exchange: string, { header }: Block): void =>
  removeDurably(recordFile(exchange, header.height));

/** Writes a pending block's record once more (S3). */
export function emitAgain({ exchange }: Pick<Folders, 'exchange'>, io: Io, block: Block): void {
  const file = emit(exchange, block);
  io.print(
    `Block ${block.header.height}, ${block.H}, was already authorized. The same record is in ${file}`,
  );
  io.print('To sign something else at this height, void it first: vpw-sign void');
}

/** What is about to be signed. */
interface Proposal {
  history: History;
  fields: Unmined;
  documents: Documents;
}

/**
 * Asks for the height and, once it is typed, signs the block. Returns the exit status: 0 when the
 * record is out, 1 when the owner declined.
 */
export async function sealOnApproval(
  { home, exchange }: Folders,
  io: Io,
  key: Key,
  { history, fields, documents }: Proposal,
): Promise<number> {
  const { height, time } = fields;
  const answer = await io.ask(
    `Type ${height}, the height, to sign this block. Anything else declines: `,
  );
  if (!approves(answer, height)) {
    io.print('Declined. Nothing was signed.');
    return 1;
  }
  const header = mine(fields);
  const block = parseRecord(jcs({ header, sig: key.sign(hashOf(header)) }));
  checkBlock(block, key.publicKey);
  saveState(home, block.H, documents);
  authorizeBlock(home, key.publicKey, history, block, time);
  const file = emit(exchange, block);
  io.print(`Block ${height}, ${block.H}, is authorized. Its record is in ${file}`);
  return 0;
}
