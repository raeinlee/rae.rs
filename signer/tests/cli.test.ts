// The command line (ADR-0153): which command runs, what it is given, and its exit status.

import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main, USAGE } from '../src/cli.ts';
import {
  ACCEPTED_0,
  AUTHORIZED_0,
  AUTHORIZED_1,
  BLOCK_1_RECORD,
  GENESIS_H,
  GENESIS_MSG,
  GENESIS_RECORD,
  GENESIS_TIME,
  putCandidate,
  readText,
  signerHome,
  temporaryFolder,
  testIo,
} from './support.ts';

describe('the command', () => {
  it('runs each command with its folders', async () => {
    const exchange = temporaryFolder();
    const fresh = join(temporaryFolder(), 'home');
    mkdirSync(fresh, { mode: 0o700 });
    expect(await main(['init', '--home', fresh], testIo().io)).toBe(0);
    const message = join(temporaryFolder(), 'message');
    writeFileSync(message, GENESIS_MSG);
    const at = ['--home', fresh, '--exchange', exchange];
    const first = testIo('0');
    first.io.time = GENESIS_TIME;
    expect(await main(['genesis', ...at, '--message', message], first.io)).toBe(0);
    expect(readText(exchange, 'record-0.json')).toBe(GENESIS_RECORD);
    putCandidate(exchange);
    expect(await main(['authorize', ...at], testIo('1').io)).toBe(0);
    expect(readText(exchange, 'record-1.json')).toBe(BLOCK_1_RECORD);
    expect(await main(['void', ...at], testIo('void 1').io)).toBe(0);
    expect(await main(['authorize', ...at], testIo('no').io)).toBe(1);
  });

  it('takes a pending record for a recovery, or none', async () => {
    const exchange = temporaryFolder();
    putCandidate(exchange);
    for (const [pending, words] of [
      [true, 'complete 1'],
      [false, 'no surviving authorization above 0'],
    ] as const) {
      const at = ['--home', signerHome(), '--exchange', exchange];
      const file = join(exchange, 'pending.json');
      writeFileSync(file, BLOCK_1_RECORD);
      const argv = ['recover', ...at, ...(pending ? ['--pending', file] : [])];
      const { io } = testIo('0', GENESIS_H, words);
      expect(await main(argv, io)).toBe(0);
    }
  });

  it.each([
    [[]],
    [['sign']],
    [['toString', '--home', 'h']],
    [['init']],
    [['init', '--home', 'h', '--exchange', 'e']],
    [['authorize', '--home', 'h']],
    [['authorize', '--exchange', 'e']],
    [['authorize', '--home', 'h', '--exchange', 'e', '--message', 'm']],
    [['authorize', '--home', 'h', '--exchange', 'e', 'extra']],
    [['authorize', '--home', 'h', '--exchange', 'e', '--yes']],
    [['genesis', '--home', 'h', '--exchange', 'e']],
    [['void', '--home', '--exchange', 'e']],
    [['void', '--home', 'h', '--exchange', 'e', '--pending', 'p']],
    [['recover', '--home', 'h', '--pending', 'p']],
  ])('explains itself when it is given %j', async (argv) => {
    const { io, shown } = testIo();
    expect(await main(argv, io)).toBe(2);
    expect(shown).toEqual([USAGE]);
  });

  it('names every command in its usage', () => {
    for (const command of ['init', 'genesis', 'authorize', 'void', 'recover']) {
      expect(USAGE).toContain(`vpw-sign ${command} `);
    }
  });

  it('says why it refuses, with nothing hidden, and ends with 1', async () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0, AUTHORIZED_1);
    chmodSync(home, 0o755);
    const { io, shown } = testIo();
    expect(await main(['authorize', '--home', home, '--exchange', 'e\u202E'], io)).toBe(1);
    expect(shown).toEqual([`Stopped. ${home}: must be open to this account only (mode 700)`]);
    chmodSync(home, 0o700);
    expect(await main(['void', '--home', `${home}\u202E`, '--exchange', 'e'], io)).toBe(1);
    expect(shown.at(-1)).toBe(`Stopped. ${home}<U+202E>: is missing`);
  });
});
