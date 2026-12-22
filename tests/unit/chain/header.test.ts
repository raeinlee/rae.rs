import { describe, expect, it } from 'vitest';
import { checkHeader, isGenesis } from '../../../src/lib/chain/header.ts';
import { FormatError } from '../../../src/lib/chain/jcs.ts';

const ORDINARY = {
  v: 1,
  height: 1,
  prev: 'ab'.repeat(32),
  time: 0,
  root: 'cd'.repeat(32),
  code: 'ef'.repeat(20),
  nonce: 0,
};
const GENESIS = {
  v: 1,
  height: 0,
  prev: '0'.repeat(64),
  time: 5,
  msg: 'TEST message,\non two lines',
  key: 'ab'.repeat(32),
  nonce: 7,
};
const without = (header: object, field: string) =>
  Object.fromEntries(Object.entries(header).filter(([key]) => key !== field));

describe('the header grammar (§4.4.2)', () => {
  it('accepts an ordinary and a genesis header', () => {
    expect(checkHeader(ORDINARY)).toEqual(ORDINARY);
    expect(checkHeader(GENESIS)).toEqual(GENESIS);
    expect(checkHeader({ ...ORDINARY, height: 2 ** 53 - 1 }).height).toBe(2 ** 53 - 1);
  });

  it('tells genesis from an ordinary header by its height', () => {
    expect(isGenesis(checkHeader(GENESIS))).toBe(true);
    expect(isGenesis(checkHeader(ORDINARY))).toBe(false);
  });

  it.each(Object.keys(ORDINARY))('refuses an ordinary header without %s', (field) => {
    expect(() => checkHeader(without(ORDINARY, field))).toThrow(FormatError);
  });

  it.each(Object.keys(GENESIS))('refuses a genesis header without %s', (field) => {
    expect(() => checkHeader(without(GENESIS, field))).toThrow(FormatError);
  });

  it('refuses an unknown field, and the fields of the other kind', () => {
    expect(() => checkHeader({ ...ORDINARY, bits: 16 })).toThrow('exactly the fields');
    expect(() => checkHeader({ ...ORDINARY, height: 0 })).toThrow('exactly the fields');
    expect(() => checkHeader({ ...GENESIS, height: 1 })).toThrow('exactly the fields');
  });

  it.each([
    ['v', 2],
    ['v', true],
    ['v', '1'],
    ['height', true],
    ['height', '1'],
    ['height', -1],
    ['height', 1.5],
    ['height', 2 ** 53],
    ['nonce', -1],
    ['nonce', '0'],
    ['time', false],
    ['time', 2 ** 53],
    ['prev', 'AB'.repeat(32)],
    ['prev', 'ab'.repeat(31)],
    ['root', 'CD'.repeat(32)],
    ['root', 'cd'.repeat(20)],
    ['code', 'EF'.repeat(20)],
    ['code', 'ef'.repeat(32)],
  ])('refuses an ordinary header whose %s is %s, naming the field', (field, value) => {
    expect(() => checkHeader({ ...ORDINARY, [field]: value })).toThrow(FormatError);
    expect(() => checkHeader({ ...ORDINARY, [field]: value })).toThrow(`header.${field}`);
  });

  it.each([
    ['v', 2],
    ['prev', `${'0'.repeat(63)}1`],
    ['time', -1],
    ['nonce', 1.5],
    ['key', 'AB'.repeat(32)],
    ['key', 'ab'.repeat(33)],
    ['msg', ''],
    ['msg', 7],
    ['msg', 'e\u0301'],
    ['msg', 'a\tb'],
    ['msg', 'a\r\nb'],
    ['msg', 'a\u0000'],
    ['msg', 'a\u007f'],
    ['msg', 'a\u0085'],
    ['msg', 'a\u009f'],
  ])('refuses a genesis header whose %s is %j, naming the field', (field, value) => {
    expect(() => checkHeader({ ...GENESIS, [field]: value })).toThrow(FormatError);
    expect(() => checkHeader({ ...GENESIS, [field]: value })).toThrow(`header.${field}`);
  });

  it('keeps the characters around the control ranges', () => {
    for (const msg of ['\n', ' ', '~', '\u00a0', '\u2028', 'é', '創世']) {
      expect(checkHeader({ ...GENESIS, msg })).toEqual({ ...GENESIS, msg });
    }
  });

  it.each([null, [], 'header', 1])('refuses %j, which is not an object', (value) => {
    expect(() => checkHeader(value)).toThrow('header must be an object');
  });
});
