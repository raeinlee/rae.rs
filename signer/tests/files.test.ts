// Reading files the signer doesn't trust (whitepaper §4.4.9 step 2, R-PUB-02).

import { execFileSync } from 'node:child_process';
import type * as fs from 'node:fs';
import { linkSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { listFolder, readRegular } from '../src/files.ts';
import { put, temporaryFolder } from './support.ts';

const open = new Set<number>();
vi.mock('node:fs', async (original) => {
  const real = await original<typeof fs>();
  return {
    ...real,
    openSync: (...args: Parameters<typeof fs.openSync>) => {
      const file = real.openSync(...args);
      open.add(file);
      return file;
    },
    closeSync: (file: number) => {
      open.delete(file);
      real.closeSync(file);
    },
    // A file system may list a folder in any order.
    readdirSync: (path: string) => real.readdirSync(path).sort().reverse(),
  };
});

describe('reading a file', () => {
  it('closes it again', () => {
    const file = join(temporaryFolder(), 'a');
    writeFileSync(file, 'four');
    readRegular(file, 4);
    expect(open.size).toBe(0);
  });

  it('gives its bytes, up to the size allowed', () => {
    const file = join(temporaryFolder(), 'a');
    writeFileSync(file, 'four');
    expect(new TextDecoder().decode(readRegular(file, 4))).toBe('four');
    expect(() => readRegular(file, 3)).toThrow(new Error('is larger than 3 bytes'));
    writeFileSync(file, '');
    expect(readRegular(file, 0)).toHaveLength(0);
  });

  it('refuses a symbolic link, a folder, a pipe and a file that is not there', () => {
    const folder = temporaryFolder();
    put(join(folder, 'real'), 'x');
    symlinkSync(join(folder, 'real'), join(folder, 'link'));
    linkSync(join(folder, 'real'), join(folder, 'hard'));
    mkdirSync(join(folder, 'folder'));
    execFileSync('mkfifo', [join(folder, 'pipe')]);
    for (const name of ['link', 'folder', 'pipe']) {
      expect(() => readRegular(join(folder, name), 9)).toThrow(new Error('is not a regular file'));
    }
    expect(() => readRegular(join(folder, 'none'), 9)).toThrow(new Error('is missing'));
    expect(readRegular(join(folder, 'hard'), 9)).toHaveLength(1);
  });
});

describe('listing a folder', () => {
  it('gives the names in order', () => {
    const folder = temporaryFolder();
    for (const name of ['b', 'a', '.hidden']) put(join(folder, name), '');
    expect(listFolder(folder)).toEqual(['.hidden', 'a', 'b']);
  });

  it('refuses a link to a folder, a file and a folder that is not there', () => {
    const folder = temporaryFolder();
    put(join(folder, 'real/file'), '');
    symlinkSync(join(folder, 'real'), join(folder, 'link'));
    for (const name of ['link', 'real/file']) {
      expect(() => listFolder(join(folder, name))).toThrow(new Error('is not a folder'));
    }
    expect(() => listFolder(join(folder, 'none'))).toThrow(new Error('is missing'));
  });
});
