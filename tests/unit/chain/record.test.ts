import { describe, expect, it } from 'vitest';
import { FormatError, jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { blockHash, genesisFields, meetsWork, mine } from '../../../src/lib/chain/mine.ts';
import { parseRecord, recordBytes } from '../../../src/lib/chain/record.ts';

const KEY = 'ab'.repeat(32);
const genesis = mine(genesisFields({ time: 7, msg: 'TEST', key: KEY }));
const sig = new Uint8Array(64).fill(0xab);

describe('mining', () => {
  it('builds genesis with identity only: height 0, a zero prev, no root and no code', () => {
    expect(genesisFields({ time: 7, msg: 'TEST', key: KEY })).toEqual({
      v: 1,
      height: 0,
      prev: '0'.repeat(64),
      time: 7,
      msg: 'TEST',
      key: KEY,
    });
  });

  it('takes the first nonce whose hash starts with 16 zero bits', () => {
    expect([...blockHash(genesis).slice(0, 2)]).toEqual([0, 0]);
    expect(meetsWork(blockHash(genesis))).toBe(true);
    for (let nonce = 0; nonce < genesis.nonce; nonce++) {
      if (meetsWork(blockHash({ ...genesis, nonce }))) throw new Error(`${nonce} comes first`);
    }
  });

  it('asks for 16 bits, no more and no less', () => {
    expect(meetsWork(Uint8Array.of(0, 0, 0xff, ...new Uint8Array(29)))).toBe(true);
    expect(meetsWork(Uint8Array.of(0, 1, ...new Uint8Array(30)))).toBe(false);
  });

  it('refuses fields outside the grammar before mining', () => {
    expect(() => mine(genesisFields({ time: 7, msg: '', key: KEY }))).toThrow(FormatError);
    expect(() => mine(genesisFields({ time: -1, msg: 'TEST', key: KEY }))).toThrow('header.time');
  });
});

describe('records', () => {
  const bytes = recordBytes(genesis, sig);

  it('reads back the header and the signature', () => {
    expect(parseRecord(bytes)).toEqual({ header: genesis, sig: 'ab'.repeat(64) });
  });

  it('refuses to write a header outside the grammar or a signature that is not 64 bytes', () => {
    expect(() => recordBytes({ ...genesis, nonce: -1 }, sig)).toThrow('header.nonce');
    expect(() => recordBytes(genesis, new Uint8Array(63))).toThrow('record.sig');
  });

  it.each([
    ['no signature', { header: genesis }, 'record must have exactly the fields header, sig'],
    ['another field', { header: genesis, sig: 'ab'.repeat(64), hash: '' }, 'exactly the fields'],
    ['an uppercase signature', { header: genesis, sig: 'AB'.repeat(64) }, 'record.sig'],
    [
      'a header outside the grammar',
      { header: { ...genesis, v: 2 }, sig: 'ab'.repeat(64) },
      'header.v',
    ],
  ])('refuses %s', (_, value, reason) => {
    expect(() => parseRecord(jcsBytes(value))).toThrow(FormatError);
    expect(() => parseRecord(jcsBytes(value))).toThrow(reason);
  });

  it('refuses a trailing line feed', () => {
    expect(() => parseRecord(Uint8Array.of(...bytes, 0x0a))).toThrow('canonical form');
  });
});
