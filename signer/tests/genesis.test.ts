// The genesis block (whitepaper §4.4.6, R-CRY-05), made with the public TEST seed: a TEST chain.

import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { authorize } from '../src/authorize.ts';
import { genesis } from '../src/genesis.ts';
import {
  ACCEPTED_0,
  AUTHORIZED_0,
  BLOCK_1_RECORD,
  GENESIS_H,
  GENESIS_MSG,
  GENESIS_RECORD,
  GENESIS_TIME,
  putCandidate,
  readText,
  signerHome,
  TEST_KEY,
  temporaryFolder,
  testIo,
} from './support.ts';

let exchange = '';
let message = '';
beforeEach(() => {
  exchange = temporaryFolder();
  message = join(temporaryFolder(), 'message.txt');
  writeFileSync(message, `${GENESIS_MSG}\n`);
});
const run = (home: string, { io }: ReturnType<typeof testIo>, time = GENESIS_TIME) => {
  io.time = time;
  return genesis({ home, exchange, message }, io);
};

describe('genesis', () => {
  it('is the worked example’s, and block 1 follows it', async () => {
    const home = signerHome();
    const test = testIo('0');
    expect(await run(home, test)).toBe(0);
    expect(readText(exchange, 'record-0.json')).toBe(GENESIS_RECORD);
    expect(test.asked).toEqual([
      'Type 0, the height, to sign this block. Anything else declines: ',
    ]);
    expect(test.shown).toEqual([
      'This starts a NEW chain. If this key already has one, stop, and run: vpw-sign recover',
      '',
      `Chain      key ${TEST_KEY}`,
      'Block      0, genesis',
      'Time       2027-01-01T00:00:00Z',
      'Message    it can never be changed once the block is public:',
      '----',
      GENESIS_MSG,
      '----',
      '',
      `Block 0, ${GENESIS_H}, is authorized. Its record is in ${exchange}/record-0.json`,
    ]);
    putCandidate(exchange);
    const next = testIo('1');
    expect(await authorize({ home, exchange }, next.io)).toBe(0);
    expect(readText(exchange, 'record-1.json')).toBe(BLOCK_1_RECORD);
  });

  it('keeps the message as written, but for one line feed at its end', async () => {
    writeFileSync(message, 'TEST one\n\n\u200Btwo\n\n');
    const test = testIo('0');
    await run(signerHome(), test);
    expect(test.shown.slice(6, 12)).toEqual(['----', 'TEST one', '', '<U+200B>two', '', '----']);
    expect(JSON.parse(readText(exchange, 'record-0.json')).header.msg).toBe(
      'TEST one\n\n\u200Btwo\n',
    );
  });

  it('signs nothing unless the owner types 0', async () => {
    const home = signerHome();
    for (const answer of ['', 'yes', '1', '00']) {
      const test = testIo(answer);
      expect(await run(home, test)).toBe(1);
      expect(test.shown.at(-1)).toBe('Declined. Nothing was signed.');
    }
    expect(readText(home, 'history.log')).toBe('');
  });

  it('refuses a message outside the grammar, before asking', async () => {
    const cases: [string | Uint8Array, string][] = [
      ['\n', 'the message: header.msg must be a non-empty string'],
      ['e\u0301', 'the message: header.msg must be in NFC'],
      ['a\r\nb', 'the message: header.msg may hold no control character but a line feed'],
      [Uint8Array.of(0xff), 'the message: is not valid UTF-8'],
      ['a'.repeat(16_385), 'the message: is larger than 16384 bytes'],
    ];
    for (const [text, reason] of cases) {
      writeFileSync(message, text);
      await expect(run(signerHome(), testIo())).rejects.toThrow(new Error(reason));
    }
    rmSync(message);
    symlinkSync('/etc/hosts', message);
    await expect(run(signerHome(), testIo())).rejects.toThrow('the message: is not a regular file');
  });

  it('is refused once the chain has one', async () => {
    await expect(run(signerHome(AUTHORIZED_0, ACCEPTED_0), testIo('0'))).rejects.toThrow(
      new Error(`This chain already has its genesis, ${GENESIS_H}`),
    );
  });

  it('writes a pending one again instead of signing another', async () => {
    const home = signerHome(AUTHORIZED_0);
    writeFileSync(message, 'TEST other');
    const test = testIo();
    expect(await run(home, test)).toBe(0);
    expect(readText(exchange, 'record-0.json')).toBe(GENESIS_RECORD);
    expect(test.shown[0]).toContain('was already authorized');
    expect(readText(home, 'history.log')).toBe(`${AUTHORIZED_0}\n`);
  });

  it('is refused while the history is missing: the key may have a chain', async () => {
    const home = signerHome();
    rmSync(join(home, 'history.log'));
    await expect(run(home, testIo('0'))).rejects.toThrow('vpw-sign recover');
  });
});
