// Recovery (whitepaper §4.4.9 "Recovery is fail-closed", R-PUB-03): what the owner must do before
// a signer without its history authorizes anything again.

import type * as fs from 'node:fs';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorize } from '../src/authorize.ts';
import { parseRecord } from '../src/block.ts';
import { loadHistory } from '../src/history.ts';
import { jcs } from '../src/jcs.ts';
import { mine } from '../src/mine.ts';
import { recover } from '../src/recover.ts';
import { signHash } from '../src/signature.ts';
import {
  ACCEPTED_0,
  ACCEPTED_1,
  AUTHORIZED_0,
  AUTHORIZED_1,
  BLOCK_1_H,
  BLOCK_1_RECORD,
  BLOCK_1_TIME,
  CLAIMS_1,
  CODE,
  GENESIS_H,
  GENESIS_RECORD,
  put,
  putCandidate,
  readText,
  signerHome,
  TEST_KEY,
  TEST_SEED,
  temporaryFolder,
  testIo,
} from './support.ts';

let failing: string | undefined;
vi.mock('node:fs', async (original) => {
  const real = await original<typeof fs>();
  return {
    ...real,
    renameSync: (from: string, to: string) => {
      if (failing !== undefined && to.endsWith(failing)) throw new Error('TEST crash');
      real.renameSync(from, to);
    },
  };
});

const T = BLOCK_1_TIME + 100;
const ATTEST = 'no surviving authorization above 0';
const line = (height: number, H: string, status: string, record?: string) =>
  `${jcs({ height, H, status, t: T, ...(record === undefined ? {} : { record }) })}\n`;
const TIP = line(0, GENESIS_H, 'authorized', GENESIS_RECORD) + line(0, GENESIS_H, 'accepted');

let exchange = '';
let home = '';
beforeEach(() => {
  failing = undefined;
  exchange = temporaryFolder();
  putCandidate(exchange);
  home = signerHome();
  rmSync(join(home, 'history.log'));
});

const history = () => readText(home, 'history.log');
const withPending = (bytes: string | Uint8Array) => {
  const pending = join(temporaryFolder(), 'pending.json');
  put(pending, bytes);
  return pending;
};
function recovering(answers: string[], pending?: string) {
  const test = testIo(...answers);
  test.io.time = T;
  const values = { home, exchange, ...(pending === undefined ? {} : { pending }) };
  return { ...test, status: recover(values, test.io) };
}
/** Another block signed with the TEST key, changed from block 1. */
function signed(change: object) {
  const { nonce: _, ...fields } = parseRecord(BLOCK_1_RECORD).header;
  const header = mine({ ...fields, ...change } as typeof fields);
  const { H } = parseRecord(jcs({ header, sig: '0'.repeat(128) }));
  return parseRecord(jcs({ header, sig: signHash(H, TEST_SEED) }));
}

describe('a recovery with nothing pending', () => {
  it('needs the public tip and the typed attestation, which it records first', async () => {
    const { status, shown, asked } = recovering(['0', GENESIS_H.slice(0, 8), ATTEST]);
    expect(await status).toBe(0);
    expect(asked).toEqual([
      'The height of its newest block: ',
      'The first 8 or more characters of that block’s hash: ',
      `Type "${ATTEST}" if that is true: `,
    ]);
    expect(shown).toEqual([
      'history.log: is missing. Nothing can be authorized before: vpw-sign recover',
      'Open the public ledger on another device, not on this Mac, and read its newest block.',
      'No record of block 1 was given or found. Look in the journal, on old machines and in backups.',
      'Recovered. Block 0 is the last accepted one, and the next one is 1.',
    ]);
    expect(history()).toBe(TIP);
    expect(readText(home, 'recovery.log')).toBe(
      `{"attestation":"${ATTEST}","t":${T},"tip":{"H":"${GENESIS_H}","height":0}}\n`,
    );
    const next = testIo('1');
    next.io.time = T;
    expect(await authorize({ home, exchange }, next.io)).toBe(0);
  });

  it('starts at the public tip, and says later that genesis and its documents are unknown', async () => {
    const claims = {
      v: 1,
      height: 2,
      tip: { height: 1, H: BLOCK_1_H, record: BLOCK_1_RECORD },
      code: CODE,
    };
    putCandidate(exchange, claims);
    const { status } = recovering(['1', BLOCK_1_H, 'no surviving authorization above 1']);
    expect(await status).toBe(0);
    const { io, shown } = testIo('no');
    io.time = T;
    await authorize({ home, exchange }, io);
    expect(shown.join('\n')).toContain('genesis not in this signer’s history');
    expect(shown.join('\n')).toContain('no copy of block 1’s documents');
  });

  it('never shows the height or the hash the candidate claims before they are typed', async () => {
    const { io, shown } = testIo();
    const seen: string[] = [];
    const answers = ['0', GENESIS_H, 'no'];
    io.ask = async (question) => {
      seen.push([...shown, question].join('\n'));
      return answers.shift() as string;
    };
    expect(await recover({ home, exchange }, io)).toBe(1);
    expect(seen).toHaveLength(3);
    expect(seen[0]).not.toMatch(/block 0|0000/i);
    expect(seen[1]).not.toMatch(/0000/);
  });

  it.each([
    [
      ['1'],
      'That is not the block the candidate follows. Publish again from the ledger’s newest block',
    ],
    [
      [''],
      'That is not the block the candidate follows. Publish again from the ledger’s newest block',
    ],
    [['0', GENESIS_H.slice(0, 7)], 'That is not the first 8 or more characters of a hash'],
    [['0', `${GENESIS_H}0`], 'That is not the first 8 or more characters of a hash'],
    [['0', '0000C213'], 'That is not the first 8 or more characters of a hash'],
    [['0', ` ${GENESIS_H}`], 'That is not the first 8 or more characters of a hash'],
    [
      ['0', '0000c214'],
      'That is not the block the candidate follows. Publish again from the ledger’s newest block',
    ],
  ])('stops after %j', async (answers, reason) => {
    await expect(recovering(answers).status).rejects.toThrow(new Error(reason));
    expect(readdirSync(home)).toEqual(['seed']);
  });

  it('changes nothing without the exact attestation', async () => {
    for (const answer of ['', 'yes', 'no surviving authorization above 1', ATTEST.toUpperCase()]) {
      const { status, shown } = recovering(['0', GENESIS_H, answer]);
      expect(await status).toBe(1);
      expect(shown.at(-1)).toBe('Nothing was changed: the signer still needs a recovery.');
      expect(readdirSync(home)).toEqual(['seed']);
    }
  });

  it('refuses a tip this key didn’t sign, before asking anything', async () => {
    const record = GENESIS_RECORD.replace('"sig":"c', '"sig":"d');
    putCandidate(exchange, { ...CLAIMS_1, tip: { ...CLAIMS_1.tip, record } });
    const { status, asked } = recovering(['0']);
    await expect(status).rejects.toThrow(
      new Error('The candidate’s tip: block 0 is not signed by this signer’s key'),
    );
    expect(asked).toEqual([]);
  });

  it('can be repeated after a crash between the attestation and the history', async () => {
    failing = 'history.log';
    const answers = ['0', GENESIS_H, ATTEST];
    await expect(recovering([...answers]).status).rejects.toThrow('TEST crash');
    expect(existsSync(join(home, 'history.log'))).toBe(false);
    await expect(authorize({ home, exchange }, testIo('1').io)).rejects.toThrow('vpw-sign recover');
    failing = undefined;
    expect(await recovering([...answers]).status).toBe(0);
    expect(readText(home, 'recovery.log').split('\n')).toHaveLength(3);
  });
});

describe('a surviving record', () => {
  it('is completed: handed over for acceptance, and pending', async () => {
    const { status, shown, asked } = recovering(
      ['0', GENESIS_H, 'complete 1'],
      withPending(BLOCK_1_RECORD),
    );
    expect(await status).toBe(0);
    expect(asked[2]).toBe('Type "complete 1" to hand it over, or "void 1" to void it: ');
    expect(shown.slice(2)).toEqual([
      `A record of block 1 survives: ${BLOCK_1_H}, made at 2027-01-02T00:00:00Z.`,
      'Recovered. Block 0 is the last accepted one, and the next one is 1.',
      `Block 1 is pending. Its record is in ${exchange}/record-1.json`,
    ]);
    expect(history()).toBe(TIP + line(1, BLOCK_1_H, 'authorized', BLOCK_1_RECORD));
    expect(readText(exchange, 'record-1.json')).toBe(BLOCK_1_RECORD);
    expect(existsSync(join(home, 'recovery.log'))).toBe(false);
    expect(await recoverable()).toContain('is readable');
  });

  it('is voided: erased, with its hash kept, and its height free', async () => {
    put(join(exchange, 'record-1.json'), BLOCK_1_RECORD);
    const { status, shown } = recovering(['0', GENESIS_H, 'void 1'], withPending(BLOCK_1_RECORD));
    expect(await status).toBe(0);
    expect(history()).toBe(TIP + line(1, BLOCK_1_H, 'authorized') + line(1, BLOCK_1_H, 'voided'));
    expect(existsSync(join(exchange, 'record-1.json'))).toBe(false);
    expect(shown.slice(-2)).toEqual([
      'Recovered. Block 0 is the last accepted one, and the next one is 1.',
      'Block 1 is void. Delete every other copy of its record, the file you gave included.',
    ]);
    expect(loadHistory(home, TEST_KEY).pending).toBeUndefined();
  });

  it('is left alone without exact words', async () => {
    for (const answer of ['', 'complete', 'complete 2', 'void', ATTEST]) {
      const { status, shown } = recovering(['0', GENESIS_H, answer], withPending(BLOCK_1_RECORD));
      expect(await status).toBe(1);
      expect(shown.at(-1)).toBe('Nothing was changed: the signer still needs a recovery.');
      expect(readdirSync(home)).toEqual(['seed']);
      expect(readdirSync(exchange)).toEqual(['candidate']);
    }
  });

  it.each([
    ['not a record', '{}', 'record must have exactly the fields header, sig'],
    [
      'forged',
      BLOCK_1_RECORD.replace('"sig":"7', '"sig":"8'),
      'block 1 is not signed by this signer’s key',
    ],
    ['the tip itself', GENESIS_RECORD, 'is block 0, and the one after the public tip is 1'],
    [
      'further on',
      signed({ height: 2 }).record,
      'is block 2, and the one after the public tip is 1',
    ],
    ['on another chain', signed({ prev: BLOCK_1_H }).record, 'block 1 does not follow block 0'],
    ['too early', signed({ time: 5 }).record, 'block 1 is earlier than block 0'],
    ['no text', Uint8Array.of(0xff), 'is not valid UTF-8'],
    ['too large', ' '.repeat(131_073), 'is larger than 131072 bytes'],
  ])('is refused when it is %s', async (_, bytes, reason) => {
    await expect(recovering(['0', GENESIS_H], withPending(bytes)).status).rejects.toThrow(
      new Error(`The pending record: ${reason}`),
    );
    expect(readdirSync(home)).toEqual(['seed']);
  });
});

/** Why a recovery is refused. */
async function recoverable(): Promise<string> {
  return recovering([]).status.then(
    () => 'recovered',
    (error: Error) => error.message,
  );
}

describe('the old history', () => {
  const unreadable = (...lines: string[]) =>
    writeFileSync(join(home, 'history.log'), lines.map((text) => `${text}\n`).join(''));

  it('must be missing, unreadable or empty', async () => {
    unreadable(AUTHORIZED_0, ACCEPTED_0);
    expect(await recoverable()).toBe(
      'The history is readable, so nothing needs a recovery. If it is an old copy, move history.log away first',
    );
    unreadable();
    const { status, shown } = recovering(['0', GENESIS_H, ATTEST]);
    expect(await status).toBe(0);
    expect(shown[0]).toBe('history.log is empty.');
    expect(readdirSync(home).sort()).toEqual([
      'history.log',
      `history.log.old-${T}`,
      'recovery.log',
      'seed',
    ]);
  });

  it('is kept aside when it was unreadable', async () => {
    unreadable('broken');
    const { status, shown } = recovering(['0', GENESIS_H, ATTEST]);
    expect(await status).toBe(0);
    expect(shown[0]).toContain('history.log: line 1: is not valid JSON');
    expect(readText(home, `history.log.old-${T}`)).toBe('broken\n');
    expect(history()).toBe(TIP);
  });

  it('may be something that is no file', async () => {
    mkdirSync(join(home, 'history.log'));
    expect(await recovering(['0', GENESIS_H, ATTEST]).status).toBe(0);
    expect(history()).toBe(TIP);
  });

  it('gives up a pending record by itself: an attestation can’t hide it', async () => {
    const noise = ['broken', '{"record":1}', 'null', jcs({ record: GENESIS_RECORD })];
    unreadable(...noise, ACCEPTED_0, AUTHORIZED_1, 'broken');
    for (const H of [BLOCK_1_H, GENESIS_H, 'older']) put(join(home, 'states', H, 'site.json'), '');
    const { status, shown, asked } = recovering(['0', GENESIS_H, ATTEST]);
    expect(await status).toBe(1);
    expect(shown).toContain(
      `A record of block 1 survives: ${BLOCK_1_H}, made at 2027-01-02T00:00:00Z.`,
    );
    expect(asked[2]).toContain('"complete 1"');
    // A crash before the new history is in place leaves the old one, and the record in it.
    failing = 'history.log';
    await expect(recovering(['0', GENESIS_H, 'complete 1']).status).rejects.toThrow('TEST crash');
    failing = undefined;
    expect(await recovering(['0', GENESIS_H, 'complete 1']).status).toBe(0);
    expect(readText(exchange, 'record-1.json')).toBe(BLOCK_1_RECORD);
    // The record is in the new history, so that voiding it later leaves no other copy here.
    expect(readdirSync(home).sort()).toEqual(['history.log', 'seed', 'states']);
    expect(readdirSync(join(home, 'states')).sort()).toEqual([BLOCK_1_H, GENESIS_H]);
  });

  it('doesn’t count a record that is in the ledger', async () => {
    unreadable('broken', AUTHORIZED_0, AUTHORIZED_1, ACCEPTED_1);
    putCandidate(exchange, {
      ...CLAIMS_1,
      height: 2,
      tip: { height: 1, H: BLOCK_1_H, record: BLOCK_1_RECORD },
    });
    const answers = ['1', BLOCK_1_H, 'no surviving authorization above 1'];
    expect(await recovering(answers).status).toBe(0);
  });

  it('is not kept when the record it holds is voided', async () => {
    unreadable('broken', AUTHORIZED_1);
    put(join(home, 'states', BLOCK_1_H, 'site.json'), 'TEST');
    const { status } = recovering(['0', GENESIS_H, 'void 1'], withPending(BLOCK_1_RECORD));
    expect(await status).toBe(0);
    expect(readdirSync(home).sort()).toEqual(['history.log', 'seed', 'states']);
    expect(readdirSync(join(home, 'states'))).toEqual([]);
    expect(history()).not.toContain('"record":"{\\"header\\":{\\"code');
  });

  it('wins over another record of the same height', async () => {
    unreadable('broken', AUTHORIZED_1);
    const other = signed({ time: BLOCK_1_TIME + 1 });
    await expect(recovering(['0', GENESIS_H], withPending(other.record)).status).rejects.toThrow(
      new Error(
        `The old history holds another record of block 1, ${BLOCK_1_H}. Run again without --pending`,
      ),
    );
  });
});
