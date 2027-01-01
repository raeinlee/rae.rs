// Authorizing a block (whitepaper §4.4.9, R-PUB-02, R-PUB-03, R-CRY-13): what the signer derives,
// when it refuses, and the order of its writes.

import type * as fs from 'node:fs';
import { existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorize } from '../src/authorize.ts';
import { parseRecord } from '../src/block.ts';
import { jcs } from '../src/jcs.ts';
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
  DOCUMENTS,
  ERASED_1,
  GENESIS_H,
  GENESIS_TIME,
  put,
  putCandidate,
  readText,
  signerHome,
  temporaryFolder,
  testIo,
  VOIDED_1,
} from './support.ts';

/** Renames that fail, as if the machine stopped there. */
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

let exchange = '';
beforeEach(() => {
  failing = undefined;
  exchange = temporaryFolder();
  putCandidate(exchange);
});

const NEXT = 'b'.repeat(40);
/** The claims of a candidate for block 2. */
const CLAIMS_2 = {
  v: 1,
  height: 2,
  tip: { height: 1, H: BLOCK_1_H, record: BLOCK_1_RECORD },
  code: NEXT,
};
const history = (home: string) => readText(home, 'history.log');
const start = () => signerHome(AUTHORIZED_0, ACCEPTED_0);
const record1 = () => join(exchange, 'record-1.json');

describe('authorizing the next block', () => {
  it('makes the worked example’s block 1 once the owner types its height', async () => {
    const home = start();
    const { io, shown, asked } = testIo('1');
    io.time = BLOCK_1_TIME;
    expect(await authorize({ home, exchange }, io)).toBe(0);
    expect(readText(record1())).toBe(BLOCK_1_RECORD);
    expect(statSync(record1()).mode & 0o777).toBe(0o640);
    expect(readdirSync(exchange).sort()).toEqual(['candidate', 'record-1.json']);
    const line = jcs({
      height: 1,
      H: BLOCK_1_H,
      status: 'authorized',
      t: BLOCK_1_TIME,
      record: BLOCK_1_RECORD,
    });
    expect(history(home)).toBe(`${AUTHORIZED_0}\n${ACCEPTED_0}\n${line}\n`);
    expect(asked).toEqual(['Type 1, the height, to sign this block. Anything else declines: ']);
    expect(shown).toContain('Block      1');
    expect(shown.join('\n')).not.toContain('no copy');
    expect(shown).toContain(`           genesis ${GENESIS_H}`);
    expect(shown).toContain(
      '+Hello, chain. This TEST document exists only to show the arithmetic.',
    );
    expect(shown.at(-1)).toBe(
      `Block 1, ${BLOCK_1_H}, is authorized. Its record is in ${record1()}`,
    );
  });

  it('signs nothing when the owner types anything else', async () => {
    for (const answer of ['', 'yes', '2', '01']) {
      const home = start();
      const before = history(home);
      const { io, shown } = testIo(answer);
      expect(await authorize({ home, exchange }, io)).toBe(1);
      expect(shown.at(-1)).toBe('Declined. Nothing was signed.');
      expect(history(home)).toBe(before);
      expect(existsSync(record1())).toBe(false);
      expect(existsSync(join(home, 'states'))).toBe(false);
    }
  });

  it('signs the time it showed, whatever the clock says later', async () => {
    const home = start();
    const { io, shown } = testIo();
    io.ask = async () => {
      io.time += 600;
      return '1';
    };
    await authorize({ home, exchange }, io);
    expect(shown).toContain('Time       2027-01-02T00:00:00Z');
    expect(parseRecord(readText(record1())).header.time).toBe(BLOCK_1_TIME);
  });

  it('signs the candidate it read, whatever happens to the folder later', async () => {
    const home = start();
    const { io } = testIo();
    io.ask = async () => {
      putCandidate(exchange, { ...CLAIMS_1, code: NEXT }, { 'site.json': 'other' });
      return '1';
    };
    await authorize({ home, exchange }, io);
    expect(readText(record1())).toBe(BLOCK_1_RECORD);
  });

  it('takes a time equal to the last block’s and refuses an earlier one', async () => {
    const { io } = testIo('1');
    io.time = GENESIS_TIME - 1;
    await expect(authorize({ home: start(), exchange }, io)).rejects.toThrow(
      new Error(
        'This Mac’s clock says 2026-12-31T23:59:59Z, earlier than block 0 (2027-01-01T00:00:00Z). Set the clock first',
      ),
    );
    io.time = GENESIS_TIME;
    expect(await authorize({ home: start(), exchange }, io)).toBe(0);
  });
});

describe('the next block after an acceptance', () => {
  it('learns that the pending block was accepted from the candidate’s tip', async () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const first = testIo('1');
    await authorize({ home, exchange }, first.io);
    putCandidate(exchange, CLAIMS_2, { ...DOCUMENTS, 'posts/worked-example.md': 'edited\n' });
    const { io, shown } = testIo('2');
    io.time = BLOCK_1_TIME + 1;
    expect(await authorize({ home, exchange }, io)).toBe(0);
    expect(shown[0]).toBe('Block 1 is in the ledger: it is accepted.');
    // Compared with the signer's own copy of block 1's documents.
    expect(shown).toContain('Documents  3: 0 added, 1 changed, 0 removed');
    expect(shown).toContain(`!!! ${CODE} → ${NEXT} (adopted)`);
    const lines = history(home).split('\n');
    expect(JSON.parse(lines[3] as string)).toEqual({
      height: 1,
      H: BLOCK_1_H,
      status: 'accepted',
      t: BLOCK_1_TIME + 1,
    });
    const { header, H } = parseRecord(readText(exchange, 'record-2.json'));
    expect(header).toMatchObject({ height: 2, prev: BLOCK_1_H, code: NEXT });
    expect(readdirSync(join(home, 'states')).sort()).toEqual([BLOCK_1_H, H].sort());
  });

  it('keeps the acceptance when the owner then declines, and drops older copies', async () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1);
    put(join(home, 'states', GENESIS_H, 'site.json'), 'old');
    putCandidate(exchange, CLAIMS_2);
    const { io, shown } = testIo('no');
    expect(await authorize({ home, exchange }, io)).toBe(1);
    expect(JSON.parse(history(home).split('\n')[3] as string)).toMatchObject({
      status: 'accepted',
    });
    expect(readdirSync(join(home, 'states'))).toEqual([]);
    expect(shown.join('\n')).toContain('This signer has no copy of block 1’s documents');
  });

  it('doesn’t use a copy that isn’t the block’s', async () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1);
    putCandidate(exchange, CLAIMS_2);
    for (const bytes of ['changed', 'a\u0000']) {
      put(join(home, 'states', BLOCK_1_H, 'site.json'), bytes);
      const { io, shown } = testIo('no');
      await authorize({ home, exchange }, io);
      expect(shown.join('\n')).toContain('This signer has no copy of block 1’s documents');
    }
  });
});

describe('a pending block', () => {
  it('is never signed again: its stored record is written once more, without a question', async () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1);
    const before = history(home);
    putCandidate(exchange, { ...CLAIMS_1, code: NEXT }, { 'site.json': 'other' });
    const { io, shown, asked } = testIo();
    expect(await authorize({ home, exchange }, io)).toBe(0);
    expect(asked).toEqual([]);
    expect(readText(record1())).toBe(BLOCK_1_RECORD);
    expect(history(home)).toBe(before);
    expect(shown).toEqual([
      `Block 1, ${BLOCK_1_H}, was already authorized. The same record is in ${record1()}`,
      'To sign something else at this height, void it first: vpw-sign void',
    ]);
  });

  it('survives a crash between the history and the output', async () => {
    const home = start();
    failing = 'record-1.json';
    const { io } = testIo('1');
    io.time = BLOCK_1_TIME;
    await expect(authorize({ home, exchange }, io)).rejects.toThrow('TEST crash');
    expect(existsSync(record1())).toBe(false);
    expect(history(home)).toContain(BLOCK_1_H);
    failing = undefined;
    const again = testIo();
    again.io.time = BLOCK_1_TIME + 999;
    expect(await authorize({ home, exchange }, again.io)).toBe(0);
    expect(readText(record1())).toBe(BLOCK_1_RECORD);
  });

  it('is forgotten when the crash left half a line, and nothing was written for it', async () => {
    const home = start();
    writeFileSync(join(home, 'history.log'), history(home) + AUTHORIZED_1.slice(0, 300));
    const { io } = testIo('1');
    io.time = BLOCK_1_TIME + 7;
    expect(await authorize({ home, exchange }, io)).toBe(0);
    expect(parseRecord(readText(record1())).header.time).toBe(BLOCK_1_TIME + 7);
    expect(history(home).split('\n')).toHaveLength(4);
  });
});

describe('the signer refuses', () => {
  const refuses = async (home: string, reason: string) => {
    const before = history(home);
    const { io, asked } = testIo('1', '2');
    await expect(authorize({ home, exchange }, io)).rejects.toThrow(new Error(reason));
    expect(asked).toEqual([]);
    expect(history(home)).toBe(before);
    expect(readdirSync(exchange)).toEqual(['candidate']);
  };

  it('a candidate on another tip than its own', async () => {
    const own = `Block 0, ${GENESIS_H}`;
    putCandidate(exchange, CLAIMS_2);
    await refuses(
      start(),
      `The candidate follows block 1, ${BLOCK_1_H}. The last block this signer knows as accepted is another. ${own}`,
    );
    putCandidate(exchange);
    await refuses(
      signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1),
      `The candidate follows block 0, ${GENESIS_H}. The last block this signer knows as accepted is another. Block 1, ${BLOCK_1_H}`,
    );
  });

  it('a tip with the right hash and another signature', async () => {
    const other = BLOCK_1_RECORD.replace('"sig":"7', '"sig":"8');
    putCandidate(exchange, { ...CLAIMS_2, tip: { ...CLAIMS_2.tip, record: other } });
    await refuses(
      signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1, ACCEPTED_1),
      'The candidate’s record of block 1 is not the one this signer made',
    );
    await refuses(
      signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1),
      'The candidate’s record of block 1 is not the one this signer made',
    );
  });

  it('a height that isn’t the next one', async () => {
    putCandidate(exchange, { ...CLAIMS_1, height: 2 });
    const reason = 'The candidate is for block 2, and the next block is 1';
    await refuses(start(), reason);
    await refuses(signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1), reason);
  });

  it('a candidate before genesis was made or accepted', async () => {
    await refuses(
      signerHome(),
      'This history has no genesis. For a new chain: vpw-sign genesis. If the key already has one: vpw-sign recover',
    );
    putCandidate(exchange, CLAIMS_2);
    await refuses(
      signerHome(AUTHORIZED_0),
      `The candidate follows block 1, ${BLOCK_1_H}. Block 0, ${GENESIS_H}, is still waiting to be accepted`,
    );
  });

  it('a candidate whose documents break a rule', async () => {
    putCandidate(exchange, CLAIMS_1, { 'posts/a.md': '\u001B' });
    await refuses(start(), 'candidate/documents/posts/a.md: holds the control character <U+001B>');
  });

  it('everything while the history is missing', async () => {
    const home = start();
    rmSync(join(home, 'history.log'));
    await expect(authorize({ home, exchange }, testIo('1').io)).rejects.toThrow('vpw-sign recover');
    expect(existsSync(join(home, 'history.log'))).toBe(false);
  });

  it('to sign when another run changed the history during the review', async () => {
    const home = start();
    const { io } = testIo();
    io.ask = async () => {
      writeFileSync(join(home, 'history.log'), `${history(home)}${ERASED_1}\n${VOIDED_1}\n`);
      return '1';
    };
    await expect(authorize({ home, exchange }, io)).rejects.toThrow(
      'history.log changed meanwhile',
    );
    expect(existsSync(record1())).toBe(false);
  });
});
