// The owner's command (R-PUB-01, R-PUB-03, R-PUB-06, §4.6.2, §4.6.4, ADR-0144, ADR-0147, ADR-0154):
//
//   pnpm vpw adopt <sha> <store> [--port <n>]                         adopts a version of the code
//   pnpm vpw publish <store> --ledger <repository>                    stages 1 and 2
//   pnpm vpw assemble <store> --ledger <repository> --record <file>   stage 4, from the signed record
//
// Every command that publishes enters the adopted code first (enter.ts). S5.5 adds the later stages:
// a command is an entry in COMMANDS. Exit status: 0 when there is nothing to publish, the site is
// assembled or the version is adopted, 1 when the run stopped, 2 for a wrong command.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Block } from '../../src/lib/chain/verify.ts';
import { type AdoptIo, adopt, adoptIo } from './adopt.ts';
import { assemble } from './assemble.ts';
import type { Candidate } from './candidate.ts';
import { type Adopted, enterAdopted } from './enter.ts';
import { newerVersion } from './newer.ts';
import { assembleOffline, prepareOffline, referenceVerify, rehearseOffline } from './offline.ts';
import { rehearse } from './rehearse.ts';
import { readLedger, readPin } from './resolve.ts';

export const USAGE = `Usage: pnpm vpw adopt <sha> <store> [--port <n>]
       pnpm vpw publish <store> --ledger <repository>
       pnpm vpw assemble <store> --ledger <repository> --record <file>`;

/** What the command does to the world beyond reading the ledger. */
export interface PublishIo extends AdoptIo {
  /** The adopted code, if this is it; or the exit status of the same command, run by that code. */
  enter(store: string, argv: string[]): Promise<Adopted | number>;
  /** A line about newer eligible versions, if there is one. Never fails. */
  newer(home: string, code: string): Promise<string | undefined>;
  /** Prepares the next block's candidate, or returns undefined for the no-op. */
  prepare(store: string, code: string, tip: Block): Candidate | undefined;
  /** Builds the candidate at `place` with the code in `home`; returns the exit status. */
  rehearse(home: string, place: string): number;
  /** Builds it again with the signed record; returns the exit status. */
  assemble(home: string, place: string): number;
  /** Has the reference verifier judge the site; throws unless it accepts it. */
  reference(home: string, site: string): void;
}

/** The real world: the console, GitHub, the steps without the network, and the reference verifier. */
export const defaultIo: PublishIo = {
  ...adoptIo,
  print: (line) => console.log(line),
  enter: (store, argv) => enterAdopted(store, 'scripts/vpw.ts', argv),
  newer: (home, code) => newerVersion(home, code, adoptIo.green),
  prepare: prepareOffline,
  rehearse: rehearseOffline,
  assemble: assembleOffline,
  reference: referenceVerify,
};

/** A command's arguments: what it was given by position, and its options. */
interface Args {
  given: string[];
  options: Record<string, string | undefined>;
}

interface Command {
  /** How many arguments it takes by position. */
  takes: number;
  /** Its options, and whether each must be there. */
  options: Record<string, 'required' | 'optional'>;
  /** Runs it; returns the exit status. */
  run(args: Args, at: { cwd: string; argv: string[] }, io: PublishIo): Promise<number>;
}

/** A command that publishes: `run` happens in the adopted code only. */
function publishing(
  options: Command['options'],
  run: (store: string, adopted: Adopted, args: Args, cwd: string, io: PublishIo) => Promise<number>,
): Command {
  return {
    takes: 1,
    options,
    async run(args, { cwd, argv }, io) {
      const store = resolve(cwd, args.given[0] as string);
      const entered = await io.enter(store, argv);
      return typeof entered === 'number' ? entered : run(store, entered, args, cwd, io);
    },
  };
}

const COMMANDS = new Map<string | undefined, Command>([
  [
    'adopt',
    {
      takes: 2,
      options: { port: 'optional' },
      run: ({ given: [sha, store], options: { port } }, { cwd }, io) =>
        adopt(sha as string, resolve(cwd, store as string), port, io),
    },
  ],
  ['publish', publishing({ ledger: 'required' }, publish)],
  ['assemble', publishing({ ledger: 'required', record: 'required' }, assembleSigned)],
]);

/** The arguments `argv` gives `command`, or undefined when it holds anything else. */
function parse(command: Command, argv: string[]): Args | undefined {
  const names = Object.keys(command.options);
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' } as const]));
  try {
    const { positionals, values } = parseArgs({ args: argv, options, allowPositionals: true });
    const missing = names.some(
      (name) => command.options[name] === 'required' && values[name] === undefined,
    );
    if (missing || positionals.length !== command.takes) return undefined;
    return { given: positionals, options: values };
  } catch {
    return undefined;
  }
}

/** Stages 1 and 2. What may use the network comes before the content is opened (ADR-0144). */
async function publish(
  store: string,
  { code, home }: Adopted,
  { options }: Args,
  _cwd: string,
  io: PublishIo,
): Promise<number> {
  const ledger = readLedger(options.ledger as string, readPin(home));
  const news = await io.newer(home, code);
  if (news !== undefined) io.print(news);
  const tip = ledger.chain.blocks.at(-1) as Block;
  const candidate = io.prepare(store, code, tip);
  if (!candidate) {
    io.print(`Nothing to publish: content and code equal block ${tip.header.height}.`);
    return 0;
  }
  io.print(`Prepared block ${candidate.height}, root ${candidate.root}.`);
  rehearse(store, candidate, ledger, (place) => io.rehearse(home, place));
  io.print(`Rehearsed block ${candidate.height}: the site builds.`);
  io.print('Nothing was published: the block is not signed yet.');
  return 1;
}

/** Stage 4. */
async function assembleSigned(
  store: string,
  { code, home }: Adopted,
  { options }: Args,
  cwd: string,
  io: PublishIo,
): Promise<number> {
  const record = new Uint8Array(readFileSync(resolve(cwd, options.record as string)));
  const pin = readPin(home);
  const { height, tree } = assemble(store, record, readLedger(options.ledger as string, pin), pin, {
    code,
    build: (place) => io.assemble(home, place),
    reference: (site) => io.reference(home, site),
  });
  io.print(
    `Assembled block ${height}: the site is the rehearsed one, and both verifiers accept it.`,
  );
  io.print(`Its tree hash is ${tree}. Nothing was published.`);
  return 0;
}

/** Runs the command, with paths relative to `cwd`; resolves to the exit status. */
export async function main(
  argv: string[],
  cwd: string,
  io: PublishIo = defaultIo,
): Promise<number> {
  const [name, ...rest] = argv;
  const command = COMMANDS.get(name);
  const args = command && parse(command, rest);
  if (!command || !args) {
    io.print(USAGE);
    return 2;
  }
  try {
    return await command.run(args, { cwd, argv }, io);
  } catch (error) {
    io.print((error as Error).message);
    return 1;
  }
}

/** Runs the command and sets `proc`'s exit status. */
export async function run(
  argv: string[],
  cwd: string,
  io: PublishIo = defaultIo,
  proc: { exitCode?: number | string | null | undefined } = process,
): Promise<void> {
  proc.exitCode = await main(argv, cwd, io);
}
