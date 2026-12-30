// The owner's command (R-PUB-01, R-PUB-03, §4.6.2, ADR-0144, ADR-0147):
//
//   pnpm vpw publish <store> --ledger <repository>                    stages 1 and 2
//   pnpm vpw assemble <store> --ledger <repository> --record <file>   stage 4, from the signed record
//
// S5.5 adds the later stages. Exit status: 0 when there is nothing to publish or the site is
// assembled, 1 when the run stopped, 2 for a wrong command.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Block } from '../../src/lib/chain/verify.ts';
import { assemble } from './assemble.ts';
import type { Candidate } from './candidate.ts';
import { assembleOffline, prepareOffline, referenceVerify, rehearseOffline } from './offline.ts';
import { rehearse } from './rehearse.ts';
import { type Ledger, readLedger, readPin, readRelease } from './resolve.ts';

export const USAGE = `Usage: pnpm vpw publish <store> --ledger <repository>
       pnpm vpw assemble <store> --ledger <repository> --record <file>`;

/** What the command does to the world beyond reading the ledger. */
export interface PublishIo {
  print(line: string): void;
  /** Prepares the next block's candidate, or returns undefined for the no-op. */
  prepare(store: string, code: string, tip: Block): Candidate | undefined;
  /** Builds the candidate at `place` with the code in `cwd`; returns the exit status. */
  rehearse(cwd: string, place: string): number;
  /** Builds it again with the signed record; returns the exit status. */
  assemble(cwd: string, place: string): number;
  /** Has the reference verifier judge the site; throws unless it accepts it. */
  reference(cwd: string, site: string): void;
}

/** The real world: the console, the steps without the network, and the reference verifier. */
export const defaultIo: PublishIo = {
  print: (line) => console.log(line),
  prepare: prepareOffline,
  rehearse: rehearseOffline,
  assemble: assembleOffline,
  reference: referenceVerify,
};

interface Args {
  store: string;
  ledger: string;
  /** The signed record's file, for `assemble` only. */
  record?: string;
}

/** What `argv` asks for, or undefined when it holds anything else. */
function parse(argv: string[]): Args | undefined {
  const [command, store, flag, ledger, recordFlag, record, ...extra] = argv;
  if (store === undefined || flag !== '--ledger' || ledger === undefined) return undefined;
  if (command === 'publish') return recordFlag === undefined ? { store, ledger } : undefined;
  if (command !== 'assemble' || recordFlag !== '--record' || extra.length > 0) return undefined;
  return record === undefined ? undefined : { store, ledger, record };
}

/** Stages 1 and 2. */
function publish(store: string, ledger: Ledger, cwd: string, io: PublishIo): number {
  const tip = ledger.chain.blocks.at(-1) as Block;
  const candidate = io.prepare(store, readRelease(store), tip);
  if (!candidate) {
    io.print(`Nothing to publish: content and code equal block ${tip.header.height}.`);
    return 0;
  }
  io.print(`Prepared block ${candidate.height}, root ${candidate.root}.`);
  rehearse(store, candidate, ledger, (place) => io.rehearse(cwd, place));
  io.print(`Rehearsed block ${candidate.height}: the site builds.`);
  io.print('Nothing was published: the block is not signed yet.');
  return 1;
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
    const pin = readPin(cwd);
    if (args.record === undefined) return publish(store, readLedger(args.ledger, pin), cwd, io);
    const record = new Uint8Array(readFileSync(resolve(cwd, args.record)));
    const { height, tree } = assemble(store, record, readLedger(args.ledger, pin), pin, {
      build: (place) => io.assemble(cwd, place),
      reference: (site) => io.reference(cwd, site),
    });
    io.print(
      `Assembled block ${height}: the site is the rehearsed one, and both verifiers accept it.`,
    );
    io.print(`Its tree hash is ${tree}. Nothing was published.`);
    return 0;
  } catch (error) {
    io.print((error as Error).message);
    return 1;
  }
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
