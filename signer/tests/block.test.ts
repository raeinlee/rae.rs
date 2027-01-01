// Headers, hashes and records (whitepaper §4.4.2), against the worked examples of §4.4.11.

import { describe, expect, it } from 'vitest';
import { checkHeader, hashOf, meetsWork, parseRecord } from '../src/block.ts';
import {
  BLOCK_1_H,
  BLOCK_1_RECORD,
  BLOCK_1_ROOT,
  BLOCK_1_TIME,
  CODE,
  GENESIS_H,
  GENESIS_RECORD,
  GENESIS_SIG,
  TEST_KEY,
} from './support.ts';

const genesis = JSON.parse(GENESIS_RECORD).header;
const ordinary = JSON.parse(BLOCK_1_RECORD).header;

describe('a record', () => {
  it('gives its header, signature and hash, and keeps its text', () => {
    expect(parseRecord(GENESIS_RECORD)).toEqual({
      header: genesis,
      H: GENESIS_H,
      sig: GENESIS_SIG,
      record: GENESIS_RECORD,
    });
    const block = parseRecord(BLOCK_1_RECORD);
    expect(block.H).toBe(BLOCK_1_H);
    expect(block.header).toMatchObject({ root: BLOCK_1_ROOT, code: CODE, time: BLOCK_1_TIME });
  });

  it.each([
    [`${BLOCK_1_RECORD}\n`, 'is not in canonical form (JCS)'],
    ['{"header":1}', 'record must have exactly the fields header, sig'],
    [
      BLOCK_1_RECORD.replace('"sig":"7', '"sig":"'),
      'record.sig must be 128 lowercase hex characters',
    ],
    [
      BLOCK_1_RECORD.replace('"height":1', '"height":"1"'),
      'header.height must be an integer from 0 to 2^53 − 1',
    ],
  ])('is refused when it is %#', (text, reason) => {
    expect(() => parseRecord(text)).toThrow(new Error(reason));
  });
});

describe('the header grammar', () => {
  it('takes both kinds of header', () => {
    expect(checkHeader(genesis)).toEqual(genesis);
    expect(checkHeader(ordinary)).toEqual(ordinary);
    expect(checkHeader({ ...genesis, msg: 'two\nlines' }).height).toBe(0);
  });

  it.each([
    [{ v: 2 }, 'header.v must be the integer 1'],
    [{ v: true }, 'header.v must be the integer 1'],
    [{ prev: 'x' }, 'header.prev must be 64 lowercase hex characters'],
    [{ time: -1 }, 'header.time must be an integer from 0 to 2^53 − 1'],
    [{ nonce: 0.5 }, 'header.nonce must be an integer from 0 to 2^53 − 1'],
    [{ root: 'x' }, 'header.root must be 64 lowercase hex characters'],
    [{ code: 'a'.repeat(64) }, 'header.code must be 40 lowercase hex characters'],
    [{ msg: 'x' }, 'header must have exactly the fields v, height, prev, time, root, code, nonce'],
  ])('refuses an ordinary header with %j', (change, reason) => {
    expect(() => checkHeader({ ...ordinary, ...change })).toThrow(new Error(reason));
  });

  it.each([
    [{ prev: '1'.repeat(64) }, 'header.prev must be 64 zeros in genesis'],
    [{ key: 'x' }, 'header.key must be 64 lowercase hex characters'],
    [{ msg: '' }, 'header.msg must be a non-empty string'],
    [{ msg: 1 }, 'header.msg must be a non-empty string'],
    [{ msg: 'e\u0301' }, 'header.msg must be in NFC'],
    [{ msg: 'a\tb' }, 'header.msg may hold no control character but a line feed'],
    [{ msg: 'a\u0085' }, 'header.msg may hold no control character but a line feed'],
    [{ root: 'x' }, 'header must have exactly the fields v, height, prev, time, msg, key, nonce'],
  ])('refuses a genesis header with %j', (change, reason) => {
    expect(() => checkHeader({ ...genesis, ...change })).toThrow(new Error(reason));
  });

  it('refuses what is no object', () => {
    for (const value of [undefined, null, 'x', []]) {
      expect(() => checkHeader(value)).toThrow(new Error('header must be an object'));
    }
  });
});

describe('the hash', () => {
  it('is SHA-256 over the canonical header', () => {
    expect(hashOf({ ...genesis, key: TEST_KEY })).toBe(GENESIS_H);
    expect(hashOf(ordinary)).toBe(BLOCK_1_H);
  });

  it('meets the proof of work with 16 leading zero bits and no fewer', () => {
    expect(meetsWork(GENESIS_H)).toBe(true);
    expect(meetsWork(`0001${'0'.repeat(60)}`)).toBe(false);
    expect(meetsWork(`1000${'0'.repeat(60)}`)).toBe(false);
  });
});
