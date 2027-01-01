// Durable writes (whitepaper §4.4.9, "Durability"): the file is synced, then its folder, before
// the call returns; a reader sees a whole file or none.

import type * as fs from 'node:fs';
import { existsSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appendDurably,
  createDurably,
  removeDurably,
  replaceDurably,
  truncateDurably,
} from '../src/durable.ts';
import { readText, temporaryFolder } from './support.ts';

const calls: string[] = [];
const open = new Map<number, string>();

vi.mock('node:fs', async (original) => {
  const real = await original<typeof fs>();
  const names = new Map<string, unknown>(Object.entries(real));
  const note = (name: string, describe: (args: unknown[], result: unknown) => string) => {
    const call = names.get(name) as (...args: unknown[]) => unknown;
    return (...args: unknown[]) => {
      const result = call(...args);
      const text = describe(args, result);
      if (text) calls.push(text);
      return result;
    };
  };
  const short = (path: unknown) => String(path).split('/').at(-1) as string;
  const file = (args: unknown[]) => open.get(args[0] as number) as string;
  return {
    ...real,
    openSync: note('openSync', ([path], fd) => {
      open.set(fd as number, short(path));
      return '';
    }),
    writeSync: note('writeSync', (args) => `write ${file(args)}`),
    ftruncateSync: note('ftruncateSync', (args) => `cut ${file(args)}`),
    fsyncSync: note('fsyncSync', (args) => `sync ${file(args)}`),
    renameSync: note('renameSync', ([from, to]) => `rename ${short(from)} ${short(to)}`),
    rmSync: note('rmSync', ([path]) => `remove ${short(path)}`),
  };
});

let folder = '';
let name = '';
beforeEach(() => {
  folder = temporaryFolder();
  name = folder.split('/').at(-1) as string;
  calls.length = 0;
});
const mode = (file: string) => statSync(file).mode & 0o777;

describe('a durable write', () => {
  it('creates a private file, once', () => {
    const file = join(folder, 'a');
    createDurably(file, 'text');
    expect(readText(file)).toBe('text');
    expect(mode(file)).toBe(0o600);
    expect(calls).toEqual(['write a', 'sync a', `sync ${name}`]);
    expect(() => createDurably(file, 'other')).toThrow('EEXIST');
    expect(readText(file)).toBe('text');
  });

  it('never creates through a link', () => {
    symlinkSync(join(folder, 'target'), join(folder, 'a'));
    expect(() => createDurably(join(folder, 'a'), 'text')).toThrow('EEXIST');
    expect(existsSync(join(folder, 'target'))).toBe(false);
  });

  it('appends to a file that is there', () => {
    const file = join(folder, 'a');
    expect(() => appendDurably(file, 'two')).toThrow('ENOENT');
    writeFileSync(file, 'one');
    appendDurably(file, 'två');
    expect(readText(file)).toBe('onetvå');
    expect(calls).toEqual(['write a', 'sync a', `sync ${name}`]);
  });

  it('cuts a file short', () => {
    writeFileSync(join(folder, 'a'), 'onetwo');
    truncateDurably(join(folder, 'a'), 3);
    expect(readText(folder, 'a')).toBe('one');
    expect(calls).toEqual(['cut a', 'sync a', `sync ${name}`]);
  });

  it('replaces a file whole, with the mode asked for, whatever a crash left', () => {
    writeFileSync(join(folder, 'a'), 'old');
    writeFileSync(join(folder, '.a.new'), 'left by a crash');
    // No usual umask would leave this mode as it is.
    replaceDurably(join(folder, 'a'), 'new', 0o666);
    expect(readText(folder, 'a')).toBe('new');
    expect(mode(join(folder, 'a'))).toBe(0o666);
    expect(readdirSync(folder)).toEqual(['a']);
    expect(calls).toEqual([
      'remove .a.new',
      'write .a.new',
      'sync .a.new',
      `sync ${name}`,
      'rename .a.new a',
      `sync ${name}`,
    ]);
  });

  it('replaces a link, not what it points to', () => {
    writeFileSync(join(folder, 'target'), 'kept');
    symlinkSync(join(folder, 'target'), join(folder, 'a'));
    symlinkSync(join(folder, 'target'), join(folder, '.a.new'));
    replaceDurably(join(folder, 'a'), 'new', 0o600);
    expect(readText(folder, 'target')).toBe('kept');
    expect(readText(folder, 'a')).toBe('new');
  });

  it('removes a file, if it is there', () => {
    writeFileSync(join(folder, 'a'), '');
    removeDurably(join(folder, 'a'));
    expect(calls).toEqual(['remove a', `sync ${name}`]);
    expect(() => removeDurably(join(folder, 'a'))).not.toThrow();
  });

  it('closes what it opens', () => {
    const file = join(folder, 'a');
    createDurably(file, '');
    const before = open.size;
    for (let i = 0; i < 20; i++) appendDurably(file, 'x');
    // A descriptor that was closed is given out again.
    expect(open.size).toBeLessThan(before + 20);
  });
});
