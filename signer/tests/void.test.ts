// Voiding a pending authorization (whitepaper §4.4.9 S4 and S5, §4.6.3, R-PUB-03).

import type * as fs from 'node:fs';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorize } from '../src/authorize.ts';
import { voidBlock } from '../src/void.ts';
import {
  ACCEPTED_0,
  ACCEPTED_1,
  AUTHORIZED_0,
  AUTHORIZED_1,
  BLOCK_1_H,
  BLOCK_1_RECORD,
  BLOCK_1_TIME,
  ERASED_1,
  GENESIS_H,
  put,
  putCandidate,
  readText,
  signerHome,
  temporaryFolder,
  testIo,
  VOIDED_1,
} from './support.ts';

let failing = false;
vi.mock('node:fs', async (original) => {
  const real = await original<typeof fs>();
  return {
    ...real,
    renameSync: (from: string, to: string) => {
      if (failing) throw new Error('TEST crash');
      real.renameSync(from, to);
    },
  };
});

let exchange = '';
let home = '';
beforeEach(() => {
  failing = false;
  exchange = temporaryFolder();
  home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1);
  put(join(exchange, 'record-1.json'), BLOCK_1_RECORD);
  put(join(home, 'states', BLOCK_1_H, 'site.json'), 'TEST');
  put(join(home, 'states', GENESIS_H, 'site.json'), 'TEST');
});
const voiding = (io: Parameters<typeof voidBlock>[1]) => voidBlock({ home, exchange }, io);

describe('voiding', () => {
  it('erases the record, its documents and its copy for the owner, and keeps its hash', async () => {
    const { io, shown, asked } = testIo('void 1');
    io.time = 13;
    expect(await voiding(io)).toBe(0);
    const history = [AUTHORIZED_0, ACCEPTED_0, ERASED_1, VOIDED_1];
    expect(readText(home, 'history.log')).toBe(history.map((line) => `${line}\n`).join(''));
    expect(readdirSync(exchange)).toEqual([]);
    expect(readdirSync(home).sort()).toEqual(['history.log', 'seed', 'states']);
    expect(readdirSync(join(home, 'states'))).toEqual([GENESIS_H]);
    expect(asked).toEqual(['Type "void 1" to void it. Anything else keeps it: ']);
    expect(shown).toEqual([
      `Block 1, ${BLOCK_1_H}, made at 2027-01-02T00:00:00Z, is authorized and not known to be accepted.`,
      'A block in the public ledger can never be voided. Look there first, on another device.',
      'Block 1 is void, and the height can be used again. Delete every other copy of its record.',
    ]);
  });

  it('needs the exact words', async () => {
    for (const answer of ['', '1', 'void', 'void 2', 'VOID 1', 'void 1 ']) {
      const before = readText(home, 'history.log');
      const { io, shown } = testIo(answer);
      expect(await voiding(io)).toBe(1);
      expect(shown.at(-1)).toBe('Kept. Nothing was voided.');
      expect(readText(home, 'history.log')).toBe(before);
      expect(existsSync(join(exchange, 'record-1.json'))).toBe(true);
    }
  });

  it('is refused when nothing is pending, so never for an accepted block', async () => {
    home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1);
    const { io, asked } = testIo('void 1');
    await expect(voiding(io)).rejects.toThrow(
      new Error('No block is pending. An accepted block can never be voided'),
    );
    expect(asked).toEqual([]);
  });

  it('leaves the block pending, and its record out of the exchange folder, after a crash', async () => {
    failing = true;
    await expect(voiding(testIo('void 1').io)).rejects.toThrow('TEST crash');
    expect(existsSync(join(exchange, 'record-1.json'))).toBe(false);
    failing = false;
    expect(await voiding(testIo('void 1').io)).toBe(0);
  });

  it('lets another block take the height', async () => {
    await voiding(testIo('void 1').io);
    putCandidate(exchange);
    const { io } = testIo('1');
    io.time = BLOCK_1_TIME + 5;
    expect(await authorize({ home, exchange }, io)).toBe(0);
    const record = readText(exchange, 'record-1.json');
    expect(JSON.parse(record).header).toMatchObject({ height: 1, time: BLOCK_1_TIME + 5 });
  });
});
