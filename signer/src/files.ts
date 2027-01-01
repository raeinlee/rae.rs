// Reading files and folders another account wrote (whitepaper §4.4.9 step 2): never through a link,
// never anything but a regular file, never more than a limit. Messages leave out the path, which
// the caller knows by a shorter name.

import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  type Stats,
} from 'node:fs';

/** What is at the path itself, not where a link there leads. */
export function lookAt(path: string): Stats {
  const stats = lstatSync(path, { throwIfNoEntry: false });
  if (!stats) throw new Error('is missing');
  return stats;
}

function checkFile(stats: Stats, limit: number): number {
  if (!stats.isFile()) throw new Error('is not a regular file');
  if (stats.size > limit) throw new Error(`is larger than ${limit} bytes`);
  return stats.size;
}

/** The bytes of a regular file of at most `limit` bytes. */
export function readRegular(path: string, limit: number): Uint8Array {
  checkFile(lookAt(path), limit);
  // The file may have been swapped since. O_NOFOLLOW refuses a link, O_NONBLOCK doesn't wait on a
  // pipe, and what was opened is checked again.
  const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const bytes = new Uint8Array(checkFile(fstatSync(file), limit));
    // A file cut short meanwhile gives fewer bytes: what was read is what gets shown and signed.
    return bytes.subarray(0, readSync(file, bytes));
  } finally {
    closeSync(file);
  }
}

/** The names in a real folder, in order. */
export function listFolder(path: string): string[] {
  if (!lookAt(path).isDirectory()) throw new Error('is not a folder');
  return readdirSync(path).sort();
}
