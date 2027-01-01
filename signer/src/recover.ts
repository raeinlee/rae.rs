// `vpw-sign recover` (whitepaper §4.4.9, R-PUB-03, ADR-0153): a signer whose history is missing or
// unreadable starts again at the public tip. The owner reads the tip on another device, then
// completes or voids a surviving record, or attests that there is none. The new history is
// written last, so a recovery that stops anywhere leaves the signer refusing.

import { existsSync, linkSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { type Block, parseRecord } from './block.ts';
import { LIMITS, readClaims } from './candidate.ts';
import { appendDurably, createDurably, replaceDurably } from './durable.ts';
import { readRegular } from './files.ts';
import {
  acceptedLine,
  authorizedLine,
  checkLink,
  HISTORY,
  loadHistory,
  NeedsRecovery,
  voidedText,
} from './history.ts';
import { jcs } from './jcs.ts';
import { openKey } from './key.ts';
import { approves, isoTime } from './review.ts';
import { emit, type Folders, type Io, withdraw } from './seal.ts';
import { checkBlock } from './signature.ts';
import { keepStates } from './states.ts';
import { decodeText, naming } from './text.ts';

const ATTESTATIONS = 'recovery.log';

/** Why this history needs a recovery. Throws if it doesn't. */
function reasonOf(home: string, key: string): string {
  try {
    if (loadHistory(home, key).text === '') return `${HISTORY} is empty.`;
  } catch (error) {
    if (error instanceof NeedsRecovery) return error.message;
    throw error;
  }
  throw new Error(
    `The history is readable, so nothing needs a recovery. If it is an old copy, move ${HISTORY} away first`,
  );
}

/**
 * The ledger's tip, once the owner has typed its height and the start of its hash. The candidate
 * brings its whole record, which this key must have signed. Nothing of it is shown before.
 */
async function askTip(exchange: string, io: Io, key: string): Promise<Block> {
  const { tip } = readClaims(exchange);
  naming('The candidate’s tip', () => checkBlock(tip, key));
  const other = new Error(
    'That is not the block the candidate follows. Publish again from the ledger’s newest block',
  );
  io.print('Open the public ledger on another device, not on this Mac, and read its newest block.');
  if (!approves(await io.ask('The height of its newest block: '), tip.header.height)) throw other;
  const start = await io.ask('The first 8 or more characters of that block’s hash: ');
  if (!/^[0-9a-f]{8,64}$/.test(start)) {
    throw new Error('That is not the first 8 or more characters of a hash');
  }
  if (!tip.H.startsWith(start)) throw other;
  return tip;
}

/** The record as the valid block after the tip. */
function successor(record: string, tip: Block, key: string): Block {
  const block = parseRecord(record);
  const next = tip.header.height + 1;
  if (block.header.height !== next) {
    throw new Error(`is block ${block.header.height}, and the one after the public tip is ${next}`);
  }
  checkBlock(block, key);
  checkLink(block, tip);
  return block;
}

/** The old history's text as far as it can be read: nothing at all, if need be. */
function oldText(home: string): string {
  try {
    return new TextDecoder().decode(readRegular(join(home, HISTORY), Number.MAX_SAFE_INTEGER));
  } catch {
    return '';
  }
}

/**
 * A valid block after the tip in the old history. Voiding erases the record, so one that is there
 * was still pending.
 */
function findPending(text: string, tip: Block, key: string): Block | undefined {
  const blocks = text.split('\n').flatMap((line) => {
    try {
      return [successor(JSON.parse(line).record, tip, key)];
    } catch {
      return [];
    }
  });
  return blocks.at(-1);
}

/** The record that survives, from the file given or from the old history. */
function survivor(file: string | undefined, old: string, tip: Block, key: string) {
  const found = findPending(old, tip, key);
  if (file === undefined) return found;
  const given = naming('The pending record', () =>
    successor(decodeText(readRegular(file, LIMITS.claims)), tip, key),
  );
  if (found && found.H !== given.H) {
    throw new Error(
      `The old history holds another record of block ${found.header.height}, ${found.H}. Run again without --pending`,
    );
  }
  return given;
}

type Choice = 'complete' | 'void' | 'none';

/** What the owner decides about the pending block, or undefined when the words aren't exact. */
async function decide(io: Io, tip: Block, pending: Block | undefined): Promise<Choice | undefined> {
  const { height } = tip.header;
  if (!pending) {
    io.print(
      `No record of block ${height + 1} was given or found. Look in the journal, on old machines and in backups.`,
    );
    const words = attestation(tip);
    return (await io.ask(`Type "${words}" if that is true: `)) === words ? 'none' : undefined;
  }
  const { header, H } = pending;
  io.print(`A record of block ${header.height} survives: ${H}, made at ${isoTime(header.time)}.`);
  const answer = await io.ask(
    `Type "complete ${header.height}" to hand it over, or "void ${header.height}" to void it: `,
  );
  if (answer === `complete ${header.height}`) return 'complete';
  return answer === `void ${header.height}` ? 'void' : undefined;
}

const attestation = ({ header }: Block) => `no surviving authorization above ${header.height}`;

/** Records what the owner typed, before anything depends on it. */
function recordAttestation(home: string, tip: Block, t: number): void {
  const path = join(home, ATTESTATIONS);
  const { height } = tip.header;
  const line = `${jcs({ attestation: attestation(tip), t, tip: { height, H: tip.H } })}\n`;
  if (existsSync(path)) appendDurably(path, line);
  else createDurably(path, line);
}

/**
 * Keeps the old history under another name, unless it holds the pending record: that is in the new
 * history now, or void, and no other copy may stay here. The old one keeps its place until the new
 * one replaces it, so after a crash in between, the record is still found.
 */
function setAside(home: string, old: string, pending: Block | undefined, t: number): void {
  const path = join(home, HISTORY);
  if (!existsSync(path) || (pending && old.includes(pending.sig))) return;
  const aside = `${path}.old-${t}`;
  try {
    linkSync(path, aside);
  } catch {
    // A folder, for one, can't be linked.
    renameSync(path, aside);
  }
}

/** Runs the recovery. Returns the exit status: 0 recovered, 1 when the owner stopped it. */
export async function recover(
  { home, exchange, pending: file }: Folders & { pending?: string },
  io: Io,
): Promise<number> {
  const { publicKey } = openKey(home);
  io.print(reasonOf(home, publicKey));
  const tip = await askTip(exchange, io, publicKey);
  const old = oldText(home);
  const pending = survivor(file, old, tip, publicKey);
  const choice = await decide(io, tip, pending);
  if (!choice) {
    io.print('Nothing was changed: the signer still needs a recovery.');
    return 1;
  }
  const t = io.now();
  if (!pending) recordAttestation(home, tip, t);
  return restart({ home, exchange }, io, { tip, pending, choice, old, t });
}

interface Restart {
  tip: Block;
  pending: Block | undefined;
  choice: Choice;
  old: string;
  t: number;
}

/** Writes the new history, then does what was decided about the pending block. */
function restart(
  { home, exchange }: Folders,
  io: Io,
  { tip, pending, choice, old, t }: Restart,
): number {
  const voided = choice === 'void' ? pending : undefined;
  const open = pending ? authorizedLine(pending, t) : '';
  const text = authorizedLine(tip, t) + acceptedLine(tip, t) + open;
  // As in `void`: the exchange folder first.
  if (voided) withdraw(exchange, voided);
  setAside(home, old, pending, t);
  replaceDurably(join(home, HISTORY), voided ? voidedText(text, voided, t) : text);
  keepStates(home, voided ? [tip] : [tip, pending]);
  const { height } = tip.header;
  io.print(
    `Recovered. Block ${height} is the last accepted one, and the next one is ${height + 1}.`,
  );
  if (voided) {
    io.print(
      `Block ${height + 1} is void. Delete every other copy of its record, the file you gave included.`,
    );
  } else if (pending) {
    io.print(`Block ${height + 1} is pending. Its record is in ${emit(exchange, pending)}`);
  }
  return 0;
}
