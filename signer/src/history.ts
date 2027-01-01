// The signer's history (whitepaper §4.4.9, R-PUB-03): `history.log`, one JCS line per entry. It is
// checked whole each time it is read, and before each write, so invariants S1 to S5 are in one
// place: `step`.

import { join } from 'node:path';
import { type Block, parseRecord } from './block.ts';
import { appendDurably, replaceDurably, truncateDurably } from './durable.ts';
import { readRegular } from './files.ts';
import { exactFields, type Fields, hexString, integer, jcs, parseStrict } from './jcs.ts';
import { checkBlock } from './signature.ts';
import { decodeText, naming } from './text.ts';

export const HISTORY = 'history.log';

type Status = 'authorized' | 'accepted' | 'voided';

interface Entry {
  height: number;
  H: string;
  status: Status;
  t: number;
  /** On an `authorized` entry, until the block is voided. */
  record?: string;
}

export interface History {
  /** The file's text. */
  text: string;
  /** The last accepted block. */
  tip: Block | undefined;
  /** The one block that is authorized and not known to be accepted. */
  pending: Block | undefined;
  /** Genesis's hash, if the history starts there. */
  genesis: string | undefined;
}

/** The history is missing or can't be trusted: only a recovery helps (fail-closed). */
export class NeedsRecovery extends Error {
  constructor(reason: string) {
    super(`${reason}. Nothing can be authorized before: vpw-sign recover`);
  }
}

const isStatus = (value: unknown): value is Status =>
  value === 'authorized' || value === 'accepted' || value === 'voided';

function checkEntry(value: unknown): Entry {
  const { status, record } = (value ?? {}) as Fields;
  const recorded = record !== undefined && status !== 'accepted' && status !== 'voided';
  const own = recorded ? ['record'] : [];
  const fields = exactFields(value, 'the entry', ['height', 'H', 'status', 't', ...own]);
  if (!isStatus(status)) throw new Error('status must be authorized, accepted or voided');
  if (recorded && typeof record !== 'string') throw new Error('record must be a string');
  integer(fields.height, 'height');
  hexString(fields.H, 'H', 64);
  integer(fields.t, 't');
  return fields as unknown as Entry;
}

/** What the entries read so far say. */
interface State {
  tip?: Block;
  genesis?: string;
  /** The authorized entry not yet accepted or voided; no block if its record was erased. */
  open?: { height: number; H: string; block: Block | undefined };
}

/** Throws unless the block may follow the last accepted one. */
export function checkLink({ header }: Block, tip: Block): void {
  const names = [`block ${header.height}`, `block ${tip.header.height}`];
  if (header.prev !== tip.H) throw new Error(names.join(' does not follow '));
  if (header.time < tip.header.time) throw new Error(names.join(' is earlier than '));
}

/** The record of an authorized entry, as a valid block of this chain. */
function blockOf({ height, H, record }: Entry, tip: Block | undefined, key: string) {
  if (record === undefined) return undefined;
  const block = parseRecord(record);
  if (block.H !== H || block.header.height !== height) {
    throw new Error('the record is another block’s');
  }
  checkBlock(block, key);
  if (tip) checkLink(block, tip);
  return block;
}

/** An authorization: S1 and S2. */
function authorized(state: State, entry: Entry, first: boolean, key: string): State {
  const { tip, open } = state;
  if (open) throw new Error(`block ${open.height} is still pending`);
  // A recovered history starts at the public tip, whatever its height.
  const next = tip ? tip.header.height + 1 : first ? entry.height : 0;
  if (entry.height !== next) throw new Error(`the next height is ${next}, not ${entry.height}`);
  const { height, H } = entry;
  return { ...state, open: { height, H, block: blockOf(entry, tip, key) } };
}

/** A voided block keeps its height and hash only, and another one must be able to follow. */
function checkErased({ height, block }: NonNullable<State['open']>, tip: Block | undefined): void {
  if (block) throw new Error('the voided record is still there');
  if (!tip && height > 0) {
    throw new Error(`block ${height} cannot be voided without the block before it`);
  }
}

/** An acceptance or a voiding, which is always about the pending block: S4 and S5. */
function settled({ open, ...state }: State, { height, H, status }: Entry): State {
  if (!open) throw new Error('no block is pending');
  if (height !== open.height || H !== open.H) throw new Error('is not about the pending block');
  if (status === 'voided') {
    checkErased(open, state.tip);
    return state;
  }
  if (!open.block) throw new Error('the accepted record is missing');
  return { ...state, tip: open.block, ...(height === 0 ? { genesis: H } : {}) };
}

/** Checks a history's text and says where it stands. Throws on the first fault. */
export function parseHistory(text: string, key: string): History {
  let state: State = {};
  for (const [index, line] of text.split('\n').slice(0, -1).entries()) {
    state = naming(`line ${index + 1}`, () => {
      const entry = parseStrict(line, checkEntry);
      return entry.status === 'authorized'
        ? authorized(state, entry, index === 0, key)
        : settled(state, entry);
    });
  }
  const { tip, genesis, open } = state;
  if (open && !open.block) throw new Error('the pending record is missing');
  if (open && !tip && open.height > 0) {
    throw new Error(`block ${open.height} has no block before it`);
  }
  return { text, tip, pending: open?.block, genesis };
}

const LINE_FEED = 0x0a;

/** The file's text. A last line without its line feed is cut off: nothing was emitted for it. */
function readWhole(home: string): string {
  const path = join(home, HISTORY);
  const bytes = readRegular(path, Number.MAX_SAFE_INTEGER);
  const length = bytes.lastIndexOf(LINE_FEED) + 1;
  if (length < bytes.length) truncateDurably(path, length);
  return decodeText(bytes.subarray(0, length));
}

/** The history in the signer's home. Throws NeedsRecovery when it is missing or faulty. */
export function loadHistory(home: string, key: string): History {
  try {
    return naming(HISTORY, () => parseHistory(readWhole(home), key));
  } catch (error) {
    throw new NeedsRecovery((error as Error).message);
  }
}

/** Checks the text that would follow, and that the file is still the one read, then writes. */
function write(home: string, key: string, seen: History, text: string): History {
  const next = parseHistory(text, key);
  if (readWhole(home) !== seen.text) {
    throw new Error(`${HISTORY} changed meanwhile: start again`);
  }
  const path = join(home, HISTORY);
  if (text.startsWith(seen.text)) appendDurably(path, text.slice(seen.text.length));
  else replaceDurably(path, text);
  return next;
}

const lineOf = (entry: Entry) => `${jcs(entry)}\n`;
const nameOf = ({ header, H }: Block) => ({ height: header.height, H });

/** The line that authorizes a block. */
export const authorizedLine = (block: Block, t: number): string =>
  lineOf({ ...nameOf(block), status: 'authorized', t, record: block.record });

/** The line that says a block is in the ledger. */
export const acceptedLine = (block: Block, t: number): string =>
  lineOf({ ...nameOf(block), status: 'accepted', t });

/** Records an authorization. */
export const authorizeBlock = (
  home: string,
  key: string,
  seen: History,
  block: Block,
  t: number,
): History => write(home, key, seen, seen.text + authorizedLine(block, t));

function pendingOf({ pending }: History): Block {
  if (!pending) throw new Error('No block is pending');
  return pending;
}

/** Records that the pending block is in the ledger. */
export const acceptPending = (home: string, key: string, seen: History, t: number): History =>
  write(home, key, seen, seen.text + acceptedLine(pendingOf(seen), t));

/**
 * The text with its last line, the pending block's, voided: the record is erased, and the height
 * and hash stay (S4).
 */
export function voidedText(text: string, block: Block, t: number): string {
  const last = text.lastIndexOf('\n', text.length - 2) + 1;
  const { record: _, ...erased } = JSON.parse(text.slice(last)) as Entry;
  return text.slice(0, last) + lineOf(erased) + lineOf({ ...nameOf(block), status: 'voided', t });
}

/** Voids the pending block. */
export const voidPending = (home: string, key: string, seen: History, t: number): History =>
  write(home, key, seen, voidedText(seen.text, pendingOf(seen), t));
