// The site's mirrors of the ledger (whitepaper §4.4.8, R-CRY-03): /chain.json and /chain/<h>.json.
// TEST blocks only.

import { describe, expect, it } from 'vitest';
import { jcs } from '../../../src/lib/chain/jcs.ts';
import { mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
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
