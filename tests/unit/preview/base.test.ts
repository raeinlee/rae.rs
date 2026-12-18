// The private preview's base path (R-PUB-04, §4.6.1): long, random, kept in a file only the owner
// can read, and never shown. Every file here is a TEST fixture in a temporary folder.

import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_FILE,
  BasePathError,
  ensureBasePath,
  newBasePath,
} from '../../../src/lib/preview/base.ts';

const store = () => mkdtempSync(join(tmpdir(), 'preview-store-'));
const SECRET = 'TESTtestTESTtestTESTtestTESTtestTESTtestTES';

/** The error ensureBasePath throws for a file holding `text` with `mode`. */
function failure(text: string, mode = 0o600): Error {
  const file = join(store(), BASE_FILE);
  writeFileSync(file, text);
  chmodSync(file, mode);
  try {
    ensureBasePath(file);
  } catch (error) {
    return error as Error;
  }
  throw new Error('ensureBasePath accepted the file');
}

describe('a new base path', () => {
  it('is 32 random bytes in base64url between two slashes', () => {
    const base = newBasePath((size) => new Uint8Array(size).fill(0xff));
    expect(base).toBe(`/${'_'.repeat(42)}8/`);
    expect(newBasePath((size) => new Uint8Array(size))).toBe(`/${'A'.repeat(43)}/`);
  });

  it('differs every time', () => {
    const bases = new Set(Array.from({ length: 50 }, () => newBasePath()));
    expect(bases.size).toBe(50);
    for (const base of bases) expect(base).toMatch(/^\/[A-Za-z0-9_-]{43}\/$/);
  });
});

describe('the base-path file', () => {
  it('is named private-preview, beside the content folder', () => {
    expect(BASE_FILE).toBe('private-preview');
  });

  it('is created when missing, readable by its owner only, and holds the path on one line', () => {
    const file = join(store(), BASE_FILE);
    const base = ensureBasePath(file);
    expect(base).toMatch(/^\/[A-Za-z0-9_-]{43}\/$/);
    expect(readFileSync(file, 'utf8')).toBe(`${base}\n`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(ensureBasePath(file)).toBe(base);
  });

  it('lets any error but an existing file through', () => {
    expect(() => ensureBasePath(join(store(), 'missing-folder', BASE_FILE))).toThrow(/ENOENT/);
    // A store the command can't write to: the error is the write's, not a later one.
    const readOnly = store();
    chmodSync(readOnly, 0o500);
    try {
      expect(() => ensureBasePath(join(readOnly, BASE_FILE))).toThrow(/EACCES/);
    } finally {
      chmodSync(readOnly, 0o700);
    }
  });

  it('accepts a path the owner wrote, with or without a final newline', () => {
    expect(ensureBasePath(join(store(), BASE_FILE))).toBeTruthy();
    for (const text of [`/${SECRET}/`, `/${SECRET}/\n`, `/${SECRET}x-_/\n`]) {
      const file = join(store(), BASE_FILE);
      writeFileSync(file, text, { mode: 0o600 });
      expect(ensureBasePath(file)).toBe(text.trim());
    }
  });

  it('is refused when another account could read or write it, naming the file only', () => {
    for (const mode of [0o640, 0o604, 0o620, 0o602, 0o644]) {
      const error = failure(`/${SECRET}/\n`, mode);
      expect(error).toBeInstanceOf(BasePathError);
      expect(error.name).toBe('BasePathError');
      expect(error.message).toMatch(/private-preview can be read or written by other accounts/);
      expect(error.message).not.toContain(SECRET);
    }
  });

  it('is refused when its path is short, guessable or badly written, without showing it', () => {
    const bad = [
      '',
      '\n',
      `${SECRET}\n`,
      `/${SECRET}\n`,
      `${SECRET}/\n`,
      `/${SECRET.slice(1)}/\n`,
      `/${SECRET}/\n\n`,
      `/${SECRET}/ \n`,
      ` /${SECRET}/\n`,
      `/${SECRET}/x/\n`,
      `/${SECRET.slice(2)}.!/\n`,
      `/${SECRET}/\r\n`,
      `/${SECRET}/\nsecond line\n`,
    ];
    for (const text of bad) {
      const error = failure(text);
      expect(error, JSON.stringify(text)).toBeInstanceOf(BasePathError);
      expect(error.message).toMatch(
        /private-preview must hold one line: a slash, at least 43 random letters, digits, - or _, and a slash/,
      );
      expect(error.message).not.toContain(SECRET.slice(2));
    }
  });
});
