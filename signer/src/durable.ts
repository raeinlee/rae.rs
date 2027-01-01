// Writes that survive a crash (whitepaper §4.4.9, "Durability"): each call returns only after the
// file and its folder are synced. On macOS, Node's fsync asks the drive to empty its cache too.

import {
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  ftruncateSync,
  openSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { utf8ToBytes } from '@noble/hashes/utils.js';

/** Opens, runs `use`, syncs and closes. */
function synced(path: string, flags: number, use: (file: number) => void, mode?: number): void {
  const file = openSync(path, flags, mode);
  try {
    use(file);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

const syncFolderOf = (path: string) => synced(dirname(path), constants.O_RDONLY, () => {});

function writeAll(file: number, text: string): void {
  let bytes: Uint8Array = utf8ToBytes(text);
  while (bytes.length > 0) bytes = bytes.subarray(writeSync(file, bytes));
}

const { O_APPEND, O_CREAT, O_EXCL, O_NOFOLLOW, O_WRONLY } = constants;

/** Creates a file with exactly this mode. Throws if anything is there, a link included. */
export function createDurably(path: string, text: string, mode = 0o600): void {
  const write = (file: number) => {
    fchmodSync(file, mode);
    writeAll(file, text);
  };
  synced(path, O_WRONLY | O_CREAT | O_EXCL, write, 0o600);
  syncFolderOf(path);
}

/** Adds to the end of a file that is there. */
export function appendDurably(path: string, text: string): void {
  synced(path, O_WRONLY | O_APPEND | O_NOFOLLOW, (file) => writeAll(file, text));
  syncFolderOf(path);
}

/** Cuts a file to its first `length` bytes. */
export function truncateDurably(path: string, length: number): void {
  synced(path, O_WRONLY | O_NOFOLLOW, (file) => ftruncateSync(file, length));
  syncFolderOf(path);
}

/** Puts a whole file in the place of what is there, if anything: a reader sees the old or the new. */
export function replaceDurably(path: string, text: string, mode?: number): void {
  const making = join(dirname(path), `.${basename(path)}.new`);
  rmSync(making, { force: true });
  createDurably(making, text, mode);
  renameSync(making, path);
  syncFolderOf(path);
}

/** Removes a file, if it is there. */
export function removeDurably(path: string): void {
  rmSync(path, { force: true });
  syncFolderOf(path);
}
