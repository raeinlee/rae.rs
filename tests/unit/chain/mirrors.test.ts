// The site's mirrors of the ledger (whitepaper §4.4.8, R-CRY-03): /chain.json and /chain/<h>.json.
// TEST blocks only.

import { describe, expect, it } from 'vitest';
import { jcs, jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { listedRecords, mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
import { GENESIS, ONE, seal, TWO } from './test-chain.ts';

const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
const RECORDS = [GENESIS, ONE, TWO].map(seal);

describe('mirrorFiles', () => {
  const files = mirrorFiles(RECORDS, 250);

  it('holds chain.json and one file per record, and nothing else', () => {
    expect([...files.keys()].sort()).toEqual([
      'chain.json',
      'chain/0.json',
      'chain/1.json',
      'chain/2.json',
    ]);
  });

  it("serves each record's exact bytes at its height", () => {
    expect(RECORDS.map((_, h) => files.get(`chain/${h}.json`))).toEqual(RECORDS);
  });

  it('lists every record in height order, none of them timestamped, as canonical JSON', () => {
    const record = (h: number) => text(RECORDS[h]);
    const block = (h: number) => `{"ots":{"status":"none"},"record":${record(h)}}`;
    expect(text(files.get('chain.json'))).toBe(
      `{"asOf":250,"blocks":[${block(0)},${block(1)},${block(2)}],"v":1}`,
    );
    const { blocks } = JSON.parse(text(files.get('chain.json'))) as {
      blocks: { record: object }[];
    };
    expect(blocks.map((b) => jcs(b.record))).toEqual(RECORDS.map(text));
  });

  it('refuses a record that is not at its height, or not canonical', () => {
    expect(() => mirrorFiles(RECORDS.slice(1), 250)).toThrow('record 0 says height 1');
    const spaced = new TextEncoder().encode(`${text(RECORDS[0])} `);
    expect(() => mirrorFiles([spaced], 250)).toThrow('canonical');
  });
});

describe('listedRecords', () => {
  const list = JSON.parse(text(mirrorFiles(RECORDS, 250).get('chain.json')));

  it("gives back each record's exact bytes, whatever its timestamp status", () => {
    expect(listedRecords(jcsBytes(list))).toEqual(RECORDS);
    const ots = { status: 'anchored', bitcoin: 900000 };
    const blocks = list.blocks.map((block: object) => ({ ...block, ots }));
    expect(listedRecords(jcsBytes({ ...list, blocks }))).toEqual(RECORDS);
  });

  it.each([
    ['another version', { ...list, v: 2 }, 'chain.v must be the integer 1'],
    ['a time that is not an integer', { ...list, asOf: '250' }, 'chain.asOf must be an integer'],
    ['blocks that are not a list', { ...list, blocks: {} }, 'chain.blocks must be a list'],
    ['a field too many', { ...list, more: 1 }, 'chain must have exactly the fields'],
    ['a block without its record', { ...list, blocks: [{ ots: {} }] }, 'chain.blocks[0] must'],
  ])('refuses %s', (_, value, reason) => {
    expect(() => listedRecords(jcsBytes(value))).toThrow(reason);
  });

  it('refuses a list that is not canonical', () => {
    const spaced = new TextEncoder().encode(JSON.stringify(list, null, 1));
    expect(() => listedRecords(spaced)).toThrow('canonical');
  });
});
