// The private preview's base path (R-PUB-04, §4.6.1, ADR-0113): a slash, 32 random bytes in
// base64url and a slash. It lives in one file beside the store's content folder, readable by its
// owner only, and is never an argument, an environment variable or a printed word. Errors name
// the file and never show what it holds.

import { randomBytes } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';

/** The base-path file's name, beside the store's content folder: <store>/private-preview. */
export const BASE_FILE = 'private-preview';

/** A base path: at least 43 base64url characters (256 bits when random) between two slashes. */
const BASE_PATH = /^\/[A-Za-z0-9_-]{43,}\/$/;

/** The base-path file was refused. The message names the file only. */
export class BasePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BasePathError';
  }
}

/** A fresh base path from 32 random bytes. */
export function newBasePath(random: (size: number) => Uint8Array = randomBytes): string {
  return `/${Buffer.from(random(32)).toString('base64url')}/`;
}

/**
 * The base path in `file`, which is made, readable by its owner only, when it doesn't exist. Fails
 * when another account could read or write the file, or it holds anything but one base path.
 */
export function ensureBasePath(file: string): string {
  try {
    writeFileSync(file, `${newBasePath()}\n`, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    // The file exists: use it. Anything else stops the preview.
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  if ((statSync(file).mode & 0o077) !== 0) {
    throw new BasePathError(
      `${file} can be read or written by other accounts: make it readable by its owner only (chmod 600)`,
    );
  }
  const text = readFileSync(file, 'utf8');
  const base = text.endsWith('\n') ? text.slice(0, -1) : text;
  if (!BASE_PATH.test(base)) {
    throw new BasePathError(
      `${file} must hold one line: a slash, at least 43 random letters, digits, - or _, and a slash`,
    );
  }
  return base;
}
