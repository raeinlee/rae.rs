// Publication and private previews run the adopted code, from its clean extract (whitepaper §2.5,
// §4.7, R-PUB-06, R-PUB-04, ADR-0154). The owner starts a command from any copy of the code. That
// copy only finds and checks the extract, and hands over to the same command there.

import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractOf, unusable } from './extract.ts';
import { readRelease } from './resolve.ts';

/** The code this process runs. */
const RUNNING = fileURLToPath(new URL('../..', import.meta.url));

/** The adopted commit, and the folder of its clean extract. */
export interface Adopted {
  code: string;
  home: string;
}

/**
 * The adopted code, when it is what this process runs. Otherwise hands over to `script` there, with
 * `argv`, and returns its exit status. Fails unless the store has a usable extract.
 */
export async function enterAdopted(
  store: string,
  script: string,
  argv: string[],
  running = RUNNING,
  over: (home: string, script: string, argv: string[]) => Promise<number> = handOver,
): Promise<Adopted | number> {
  const code = release(store);
  const home = extractOf(store, code);
  const reason = unusable(home, code);
  if (reason !== undefined) {
    throw new Error(
      `The extract of the adopted version ${code} ${reason}\nAdopt it again: pnpm vpw adopt ${code} <store>`,
    );
  }
  if (realpathSync(running) === realpathSync(home)) return { code, home };
  return over(home, script, argv);
}

function release(store: string): string {
  try {
    return readRelease(store);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nAdopt a version: pnpm vpw adopt <sha> <store>`);
  }
}

interface Child {
  kill(signal: NodeJS.Signals): unknown;
  once(event: 'exit', listener: (status: number | null) => void): unknown;
  once(event: 'error', listener: (error: Error) => void): unknown;
}
interface Signals {
  on(signal: string, listener: () => void): unknown;
  off(signal: string, listener: () => void): unknown;
}
type Start = (command: string, args: string[], options: { stdio: 'inherit' }) => Child;

/**
 * Runs `script` of the code in `home` from the folder this process is in, with that code's own Node
 * if it has one, and resolves to its exit status. Ctrl-C reaches both processes: this one waits.
 */
export function handOver(
  home: string,
  script: string,
  argv: string[],
  proc: Signals = process,
  start: Start = spawn,
): Promise<number> {
  const own = join(home, 'node_modules/.bin/node');
  const node = existsSync(own) ? own : process.execPath;
  const child = start(node, [join(home, script), ...argv], { stdio: 'inherit' });
  const wait = () => {};
  const stop = () => void child.kill('SIGTERM');
  proc.on('SIGINT', wait);
  proc.on('SIGTERM', stop);
  return new Promise<number>((resolve, reject) => {
    child.once('exit', (status: number | null) => resolve(status ?? 1));
    child.once('error', reject);
  }).finally(() => {
    proc.off('SIGINT', wait);
    proc.off('SIGTERM', stop);
  });
}
