// The first half of stage 1 of a publication (whitepaper §4.6.2, R-PUB-01): the adopted version and
// the ledger's chain. Every store and ledger is a TEST fixture in a temporary folder.

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readLedger, readPin, readRecords, readRelease } from '../../../scripts/publish/resolve.ts';
import {
  ADOPTED,
  bareLedger,
  blockFiles,
  git,
  someState,
  testRecords,
  testStore,
} from '../../fixtures/publication.ts';

const temporary = () => mkdtempSync(join(tmpdir(), 'resolve-'));

describe('the adopted version', () => {
  it('is the code in release.json', () => {
    expect(readRelease(testStore().store)).toBe(ADOPTED);
  });

  it.each([
    ['is missing', undefined],
    ['is not JSON', 'code'],
    ['names no code', '{}'],
    ['is null', 'null'],
    ['holds a short commit', '{"code":"abc1234"}'],
    ['holds uppercase hex', JSON.stringify({ code: 'A'.repeat(40) })],
    ['holds anything else', JSON.stringify({ code: ADOPTED, note: 'x' })],
  ])('is refused when the file %s', (_, text) => {
    const store = temporary();
    if (text !== undefined) writeFileSync(join(store, 'release.json'), text);
    expect(() => readRelease(store)).toThrow(/release\.json/);
  });
});

describe("the ledger's chain", () => {
  it('is read from the repository and verified', () => {
    const dir = temporary();
    const records = testRecords([someState(), someState()]);
    const ledger = bareLedger(dir, blockFiles(records));
    expect(readLedger(ledger, undefined).records).toEqual(records);
    expect(readLedger(ledger, undefined).chain.blocks.map(({ header }) => header.height)).toEqual([
      0, 1, 2,
    ]);
  });

  // Twelve files that aren't blocks: mining that many takes too long for a unit test.
  it('orders records by height, not by name', () => {
    const heights = Array.from({ length: 12 }, (_, height) => String(height));
    const files = Object.fromEntries(heights.map((height) => [`blocks/${height}.json`, height]));
    const records = readRecords(bareLedger(temporary(), files));
    expect(records.map((record) => new TextDecoder().decode(record))).toEqual(heights);
  });

  it('is refused when a record was changed', () => {
    const files = blockFiles(testRecords([someState()]));
    const text = new TextDecoder().decode(files['blocks/1.json']);
    files['blocks/1.json'] = new TextEncoder().encode(text.replace(ADOPTED, 'b'.repeat(40)));
    const ledger = bareLedger(temporary(), files);
    expect(() => readLedger(ledger, undefined)).toThrow(/ledger.*block 1.*work/);
  });

  it('is refused when a height is missing', () => {
    const { 'blocks/1.json': _, ...files } = blockFiles(testRecords([someState(), someState()]));
    expect(() => readLedger(bareLedger(temporary(), files), undefined)).toThrow(/blocks\/1\.json/);
  });

  it('is refused when blocks/ holds another file', () => {
    const files = { ...blockFiles(testRecords([])), 'blocks/notes.txt': 'x' };
    expect(() => readLedger(bareLedger(temporary(), files), undefined)).toThrow(
      /blocks\/notes\.txt/,
    );
  });

  it('is refused when it is not the pinned chain', () => {
    const ledger = bareLedger(temporary(), blockFiles(testRecords([])));
    const pin = { genesis: '0'.repeat(64), key: '0'.repeat(64) };
    expect(() => readLedger(ledger, pin)).toThrow(/pin/);
  });

  it('is refused when the repository is empty or absent', () => {
    const dir = temporary();
    git(dir, 'init', '--quiet', '--bare', 'empty.git');
    expect(() => readLedger(join(dir, 'empty.git'), undefined)).toThrow(/ledger/);
    expect(() => readLedger(join(dir, 'absent.git'), undefined)).toThrow(/ledger/);
  });
});

describe('the pin', () => {
  it('is absent before the owner adds it, and read once it is there', () => {
    const dir = temporary();
    expect(readPin(dir)).toBeUndefined();
    const pin = { genesis: '1'.repeat(64), key: '2'.repeat(64) };
    writeFileSync(join(dir, 'chain.pin.json'), JSON.stringify(pin, null, 2));
    expect(readPin(dir)).toEqual(pin);
  });

  it.each(['{}', 'x', JSON.stringify({ genesis: '1'.repeat(64), key: 2 })])(
    'is refused when it is malformed: %s',
    (text) => {
      const dir = temporary();
      writeFileSync(join(dir, 'chain.pin.json'), text);
      expect(() => readPin(dir)).toThrow(/chain\.pin\.json/);
    },
  );
});
