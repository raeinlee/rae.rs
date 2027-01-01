// The signer's history (whitepaper §4.4.9, R-PUB-03): its form, its invariants S1 to S5, and what a
// crash can leave.

import { mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseRecord } from '../src/block.ts';
import {
  acceptPending,
  authorizeBlock,
  loadHistory,
  NeedsRecovery,
  parseHistory,
  voidPending,
} from '../src/history.ts';
import { jcs } from '../src/jcs.ts';
import { mine } from '../src/mine.ts';
import { signHash } from '../src/signature.ts';
import {
  ACCEPTED_0,
  ACCEPTED_1,
  AUTHORIZED_0,
  AUTHORIZED_1,
  BLOCK_1_H,
  BLOCK_1_RECORD,
  ERASED_1,
  GENESIS_H,
  GENESIS_RECORD,
  readText,
  signerHome,
  TEST_KEY,
  TEST_SEED,
  VOIDED_1,
} from './support.ts';

const text = (...lines: string[]) => lines.map((line) => `${line}\n`).join('');
const parse = (...lines: string[]) => parseHistory(text(...lines), TEST_KEY);
const genesis = parseRecord(GENESIS_RECORD);
const block1 = parseRecord(BLOCK_1_RECORD);
const entry = (line: string, change: object) => jcs({ ...JSON.parse(line), ...change });

/** A signed block with these header fields changed from block 1's. */
function signed(change: object) {
  const { nonce: _, ...fields } = block1.header;
  const header = mine({ ...fields, ...change } as typeof fields);
  const { H } = parseRecord(jcs({ header, sig: '0'.repeat(128) }));
  return parseRecord(jcs({ header, sig: signHash(H, TEST_SEED) }));
}
const authorized = (block: typeof block1) =>
  jcs({
    height: block.header.height,
    H: block.H,
    status: 'authorized',
    t: 1,
    record: block.record,
  });

describe('a history', () => {
  it('knows the last accepted block, the pending one and genesis', () => {
    expect(parse()).toEqual({ text: '', tip: undefined, pending: undefined, genesis: undefined });
    expect(parse(AUTHORIZED_0)).toMatchObject({ tip: undefined, pending: genesis });
    expect(parse(AUTHORIZED_0)).toMatchObject({ genesis: undefined });
    expect(parse(AUTHORIZED_0, ACCEPTED_0)).toMatchObject({
      tip: genesis,
      pending: undefined,
      genesis: GENESIS_H,
    });
    expect(parse(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1)).toEqual({
      text: text(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1),
      tip: genesis,
      pending: block1,
      genesis: GENESIS_H,
    });
    const done = parse(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1);
    expect(done).toMatchObject({ tip: block1, pending: undefined, genesis: GENESIS_H });
  });

  it('may start at a later block that was accepted, as a recovery writes it', () => {
    expect(parse(AUTHORIZED_1, ACCEPTED_1)).toMatchObject({ tip: block1, genesis: undefined });
  });

  it('lets a voided height be used again', () => {
    const again = signed({ time: block1.header.time + 5 });
    const lines = [AUTHORIZED_0, ACCEPTED_0, ERASED_1, VOIDED_1];
    expect(parse(...lines)).toMatchObject({ tip: genesis, pending: undefined });
    expect(parse(...lines, authorized(again))).toMatchObject({ pending: again });
    const erased = jcs({ height: 0, H: GENESIS_H, status: 'authorized', t: 1 });
    const voided = jcs({ height: 0, H: GENESIS_H, status: 'voided', t: 1 });
    expect(parse(erased, voided, AUTHORIZED_0)).toMatchObject({ pending: genesis });
  });

  const late = signed({ time: 5, prev: GENESIS_H });
  const unlinked = signed({ prev: BLOCK_1_H });
  const skipped = signed({ height: 2, prev: GENESIS_H });
  it.each([
    ['two pending', [AUTHORIZED_0, AUTHORIZED_1], 2, 'block 0 is still pending'],
    ['accepted twice', [AUTHORIZED_0, ACCEPTED_0, ACCEPTED_0], 3, 'no block is pending'],
    ['another accepted', [AUTHORIZED_0, ACCEPTED_1], 2, 'is not about the pending block'],
    [
      'another hash',
      [AUTHORIZED_0, entry(ACCEPTED_0, { H: BLOCK_1_H })],
      2,
      'is not about the pending block',
    ],
    [
      'voided after acceptance',
      [AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1, VOIDED_1],
      5,
      'no block is pending',
    ],
    [
      'voided, not erased',
      [AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, VOIDED_1],
      4,
      'the voided record is still there',
    ],
    [
      'accepted, but erased',
      [AUTHORIZED_0, ACCEPTED_0, ERASED_1, ACCEPTED_1],
      4,
      'the accepted record is missing',
    ],
    [
      'a skipped height',
      [AUTHORIZED_0, ACCEPTED_0, authorized(skipped)],
      3,
      'the next height is 1, not 2',
    ],
    [
      'a second genesis',
      [AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_0],
      3,
      'the next height is 1, not 0',
    ],
    [
      'a height after a voided start',
      [
        jcs({ height: 0, H: GENESIS_H, status: 'authorized', t: 1 }),
        jcs({ height: 0, H: GENESIS_H, status: 'voided', t: 1 }),
        AUTHORIZED_1,
      ],
      3,
      'the next height is 0, not 1',
    ],
    [
      'a wrong link',
      [AUTHORIZED_0, ACCEPTED_0, authorized(unlinked)],
      3,
      'block 1 does not follow block 0',
    ],
    [
      'an earlier time',
      [AUTHORIZED_0, ACCEPTED_0, authorized(late)],
      3,
      'block 1 is earlier than block 0',
    ],
    [
      'a start that was voided',
      [ERASED_1, VOIDED_1],
      2,
      'block 1 cannot be voided without the block before it',
    ],
    [
      'another record',
      [entry(AUTHORIZED_0, { record: BLOCK_1_RECORD })],
      1,
      'the record is another block’s',
    ],
    ['another height', [entry(AUTHORIZED_0, { height: 1 })], 1, 'the record is another block’s'],
    [
      'a forged record',
      [entry(AUTHORIZED_0, { record: GENESIS_RECORD.replace('"sig":"c', '"sig":"d') })],
      1,
      'block 0 is not signed by this signer’s key',
    ],
    [
      'a record on the wrong line',
      [AUTHORIZED_0, entry(ACCEPTED_0, { record: GENESIS_RECORD })],
      2,
      'the entry must have exactly the fields height, H, status, t',
    ],
    [
      'a record on a voided line',
      [AUTHORIZED_0, ACCEPTED_0, ERASED_1, entry(VOIDED_1, { record: BLOCK_1_RECORD })],
      4,
      'the entry must have exactly the fields height, H, status, t',
    ],
    [
      'a record with another hash',
      [entry(AUTHORIZED_0, { H: BLOCK_1_H })],
      1,
      'the record is another block’s',
    ],
    [
      'another height accepted',
      [AUTHORIZED_0, entry(ACCEPTED_0, { height: 1 })],
      2,
      'is not about the pending block',
    ],
    [
      'an unknown status',
      [entry(AUTHORIZED_0, { status: 'done' })],
      1,
      'status must be authorized, accepted or voided',
    ],
    ['a bad time', [entry(AUTHORIZED_0, { t: 'x' })], 1, 't must be an integer from 0 to 2^53 − 1'],
    [
      'a bad height',
      [entry(ERASED_1, { height: 'x' })],
      1,
      'height must be an integer from 0 to 2^53 − 1',
    ],
    ['a bad hash', [entry(ERASED_1, { H: 'x' })], 1, 'H must be 64 lowercase hex characters'],
    [
      'a record that is no text',
      [entry(AUTHORIZED_0, { record: 1 })],
      1,
      'record must be a string',
    ],
    ['an empty line', [AUTHORIZED_0, ''], 2, 'is not valid JSON'],
    ['a line that is no object', ['1'], 1, 'the entry must be an object'],
    ['another form', [AUTHORIZED_0.replace(',', ', ')], 1, 'is not in canonical form (JCS)'],
  ])('is refused with %s', (_, lines, line, reason) => {
    expect(() => parse(...lines)).toThrow(new Error(`line ${line}: ${reason}`));
  });

  it('is refused when it ends with an erased record that nothing voided', () => {
    expect(() => parse(AUTHORIZED_0, ACCEPTED_0, ERASED_1)).toThrow(
      new Error('the pending record is missing'),
    );
  });

  it('is refused when it ends with a start that was never accepted', () => {
    expect(() => parse(AUTHORIZED_1)).toThrow(new Error('block 1 has no block before it'));
  });
});

describe('the history’s file', () => {
  const load = (home: string) => loadHistory(home, TEST_KEY);

  it('is read whole', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    utimesSync(join(home, 'history.log'), 1, 1);
    expect(load(home)).toMatchObject({ tip: genesis });
    // Reading a whole file writes nothing.
    expect(statSync(join(home, 'history.log')).mtimeMs).toBe(1000);
  });

  it('needs recovery when it is missing or unreadable', () => {
    const home = signerHome();
    const file = join(home, 'history.log');
    const fails = (reason: string) => {
      expect(() => load(home)).toThrow(NeedsRecovery);
      expect(() => load(home)).toThrow(
        new Error(`history.log: ${reason}. Nothing can be authorized before: vpw-sign recover`),
      );
    };
    rmSync(file);
    fails('is missing');
    mkdirSync(file);
    fails('is not a regular file');
    rmSync(file, { recursive: true });
    writeFileSync(file, text(AUTHORIZED_0).replace('"height"', '"heighT"'));
    fails('line 1: the entry must have exactly the fields height, H, status, t, record');
    writeFileSync(file, Uint8Array.of(0xff, 0x0a));
    fails('is not valid UTF-8');
  });

  it('loses a last line without its line feed, in the file too', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const file = join(home, 'history.log');
    const whole = readText(file);
    writeFileSync(file, whole + AUTHORIZED_1);
    expect(load(home)).toMatchObject({ tip: genesis, pending: undefined });
    expect(readText(file)).toBe(whole);
    // Cut inside a character of two bytes, and with nothing whole before it.
    writeFileSync(file, Uint8Array.of(0x7b, 0xc3));
    expect(load(home).text).toBe('');
    expect(readText(file)).toBe('');
  });
});

describe('writing the history', () => {
  const load = (home: string) => loadHistory(home, TEST_KEY);

  it('authorizes, then accepts, by adding lines', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const file = statSync(join(home, 'history.log')).ino;
    const pending = authorizeBlock(home, TEST_KEY, load(home), block1, 12);
    expect(statSync(join(home, 'history.log')).ino).toBe(file);
    expect(pending).toMatchObject({ tip: genesis, pending: block1 });
    expect(readText(home, 'history.log')).toBe(text(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1));
    const done = acceptPending(home, TEST_KEY, pending, 13);
    expect(done).toMatchObject({ tip: block1, pending: undefined });
    expect(readText(home, 'history.log')).toBe(
      text(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1),
    );
  });

  it('voids by erasing the record and keeping the height and hash', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1);
    const after = voidPending(home, TEST_KEY, load(home), 13);
    expect(after).toMatchObject({ tip: genesis, pending: undefined });
    expect(readText(home, 'history.log')).toBe(text(AUTHORIZED_0, ACCEPTED_0, ERASED_1, VOIDED_1));
  });

  it('refuses what its rules forbid, and writes nothing', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const before = readText(home, 'history.log');
    const skipped = signed({ height: 2 });
    expect(() => authorizeBlock(home, TEST_KEY, load(home), skipped, 1)).toThrow(
      'the next height is 1',
    );
    expect(() => acceptPending(home, TEST_KEY, load(home), 1)).toThrow(
      new Error('No block is pending'),
    );
    expect(() => voidPending(home, TEST_KEY, load(home), 1)).toThrow(
      new Error('No block is pending'),
    );
    expect(readText(home, 'history.log')).toBe(before);
  });

  it('refuses to write over what another run wrote meanwhile', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const seen = load(home);
    authorizeBlock(home, TEST_KEY, seen, block1, 12);
    const written = readText(home, 'history.log');
    const reason = new Error('history.log changed meanwhile: start again');
    expect(() => authorizeBlock(home, TEST_KEY, seen, signed({ time: 1798848001 }), 12)).toThrow(
      reason,
    );
    const pending = load(home);
    acceptPending(home, TEST_KEY, pending, 13);
    expect(() => voidPending(home, TEST_KEY, pending, 13)).toThrow(reason);
    expect(readText(home, 'history.log')).toBe(`${written}${ACCEPTED_1}\n`);
  });
});
