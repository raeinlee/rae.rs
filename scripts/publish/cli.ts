// `pnpm vpw publish <store> --ledger <repository>` (R-PUB-01, §4.6.2, ADR-0144), the owner's
// command. So far it runs stages 1 and 2, resolve and
// prepare, then the rehearsal; S5.3 to S5.5 add the others. Exit status:
// 0 when there is nothing to publish, 1 when the run stopped, 2 for a wrong command.

import { resolve } from 'node:path';
import type { Block } from '../../src/lib/chain/verify.ts';
import type { Candidate } from './candidate.ts';
import { prepareOffline, rehearseOffline } from './offline.ts';
import { rehearse } from './rehearse.ts';
import { readLedger, readPin, readRelease } from './resolve.ts';

export const USAGE = 'Usage: pnpm vpw publish <store> --ledger <repository>';

/** What the command does to the world beyond reading the ledger. */
export interface PublishIo {
  print(line: string): void;
  /** Prepares the next block's candidate, or returns undefined for the no-op. */
  prepare(store: string, code: string, tip: Block): Candidate | undefined;
  /** Builds the candidate at `place` with the code in `cwd`; returns the exit status. */
  rehearse(cwd: string, place: string): number;
}

/** The real world: the console, and the two steps without the network. */
export const defaultIo: PublishIo = {
  print: (line) => console.log(line),
  prepare: prepareOffline,
  rehearse: rehearseOffline,
};

/** The store and ledger in `argv`, or undefined when it holds anything else. */
function parse(argv: string[]): { store: string; ledger: string } | undefined {
  const [command, store, flag, ledger, ...extra] = argv;
  if (command !== 'publish' || flag !== '--ledger' || extra.length > 0) return undefined;
  if (store === undefined || ledger === undefined) return undefined;
  return { store, ledger };
}

/** Runs the command from the code at `cwd`; returns the exit status. */
export function main(argv: string[], cwd: string, io: PublishIo = defaultIo): number {
  const args = parse(argv);
  if (!args) {
    io.print(USAGE);
    return 2;
  }
  try {
    const store = resolve(cwd, args.store);
    const code = readRelease(store);
    const ledger = readLedger(args.ledger, readPin(cwd));
    const tip = ledger.chain.blocks.at(-1) as Block;
    const candidate = io.prepare(store, code, tip);
    if (!candidate) {
      io.print(`Nothing to publish: content and code equal block ${tip.header.height}.`);
      return 0;
    }
    io.print(`Prepared block ${candidate.height}, root ${candidate.root}.`);
    rehearse(store, candidate, ledger, (place) => io.rehearse(cwd, place));
    io.print(`Rehearsed block ${candidate.height}: the site builds.`);
    io.print('Nothing was published: the later stages are not built yet.');
  } catch (error) {
    io.print((error as Error).message);
  }
  return 1;
}

/** Runs the command and sets `proc`'s exit status. */
export function run(
  argv: string[],
  cwd: string,
  io: PublishIo = defaultIo,
  proc: { exitCode?: number | string | null | undefined } = process,
): void {
  proc.exitCode = main(argv, cwd, io);
}
