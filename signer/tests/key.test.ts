// The seed and the one signing function (whitepaper §2.5, §4.4.9, D-18, R-CRY-13). The only seed
// these tests use is the public TEST one.

import {
  chmodSync,
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { bytesToHex } from '@noble/hashes/utils.js';
import { describe, expect, it } from 'vitest';
import { init } from '../src/init.ts';
import { openKey } from '../src/key.ts';
import {
  GENESIS_H,
  GENESIS_SIG,
  readText,
  signerHome,
  TEST_KEY,
  TEST_SEED,
  temporaryFolder,
  testIo,
} from './support.ts';

const seedText = `${bytesToHex(TEST_SEED)}\n`;

describe('the key', () => {
  it('knows its public key and signs a block’s hash', () => {
    const key = openKey(signerHome());
    expect(key.publicKey).toBe(TEST_KEY);
    expect(key.sign(GENESIS_H)).toBe(GENESIS_SIG);
  });

  it.each([0o640, 0o604, 0o620])('is refused when the seed’s mode is %o', (mode) => {
    const home = signerHome();
    chmodSync(join(home, 'seed'), mode);
    expect(() => openKey(home)).toThrow(
      new Error('seed: must be readable by this account only (mode 600)'),
    );
  });

  it.each([0o750, 0o701])('is refused when the home’s mode is %o', (mode) => {
    const home = signerHome();
    chmodSync(home, mode);
    expect(() => openKey(home)).toThrow(
      new Error(`${home}: must be open to this account only (mode 700)`),
    );
  });

  it('is refused when the seed is missing, a link or malformed, without showing it', () => {
    const home = signerHome();
    const seed = join(home, 'seed');
    for (const text of [
      '',
      seedText.trim(),
      `${seedText}\n`,
      seedText.toUpperCase(),
      `x${seedText}`,
    ]) {
      writeFileSync(seed, text);
      expect(() => openKey(home)).toThrow(
        new Error('seed: must be 64 lowercase hex characters and a line feed'),
      );
    }
    rmSync(seed);
    expect(() => openKey(home)).toThrow(new Error('seed: is missing'));
    symlinkSync(join(home, 'history.log'), seed);
    expect(() => openKey(home)).toThrow(new Error('seed: is not a regular file'));
  });
});

describe('init', () => {
  const emptyHome = () => {
    const home = join(temporaryFolder(), 'home');
    mkdirSync(home, { mode: 0o700 });
    return home;
  };

  it('makes the seed and an empty history, both private, and shows the public key only', async () => {
    const home = emptyHome();
    const { io, shown } = testIo();
    expect(await init({ home }, io)).toBe(0);
    expect(readText(home, 'seed')).toBe(seedText);
    expect(readText(home, 'history.log')).toBe('');
    for (const name of ['seed', 'history.log']) {
      expect(statSync(join(home, name)).mode & 0o777).toBe(0o600);
    }
    expect(shown).toEqual([
      `The public key is ${TEST_KEY}`,
      `The seed is in ${home}/seed. Nothing shows it. Back it up offline now, from this account.`,
    ]);
  });

  it('never overwrites a seed or a history, and leaves the other one alone', async () => {
    for (const name of ['seed', 'history.log']) {
      const home = emptyHome();
      writeFileSync(join(home, name), 'kept');
      await expect(init({ home }, testIo().io)).rejects.toThrow(
        new Error(`${name} is already there: this account has a key or a history`),
      );
      expect(readText(home, name)).toBe('kept');
      expect(existsSync(join(home, name === 'seed' ? 'history.log' : 'seed'))).toBe(false);
    }
  });

  it('needs a home that is a private folder', async () => {
    const home = emptyHome();
    chmodSync(home, 0o755);
    await expect(init({ home }, testIo().io)).rejects.toThrow('(mode 700)');
    expect(existsSync(join(home, 'seed'))).toBe(false);
    await expect(init({ home: join(home, 'none') }, testIo().io)).rejects.toThrow('is missing');
    writeFileSync(join(home, 'file'), '', { mode: 0o600 });
    await expect(init({ home: join(home, 'file') }, testIo().io)).rejects.toThrow(
      'is not a folder',
    );
  });
});
