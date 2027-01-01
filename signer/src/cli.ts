// The command line (ADR-0153). Every folder is an argument: none is written in the code.

import { parseArgs } from 'node:util';
import { authorize } from './authorize.ts';
import { genesis } from './genesis.ts';
import { init } from './init.ts';
import { recover } from './recover.ts';
import type { Folders, Io } from './seal.ts';
import { visible } from './text.ts';
import { voidBlock } from './void.ts';

export const USAGE = `Usage: vpw-sign init      --home <folder>
       vpw-sign genesis   --home <folder> --exchange <folder> --message <file>
       vpw-sign authorize --home <folder> --exchange <folder>
       vpw-sign void      --home <folder> --exchange <folder>
       vpw-sign recover   --home <folder> --exchange <folder> [--pending <file>]`;

type Values = Folders & { message: string; pending?: string };

interface Command {
  /** The options it needs. */
  needs: (keyof Values)[];
  /** The options it can do without. It takes no others. */
  takes?: (keyof Values)[];
  run(values: Values, io: Io): Promise<number>;
}

const COMMANDS = new Map<string | undefined, Command>([
  ['init', { needs: ['home'], run: init }],
  ['genesis', { needs: ['home', 'exchange', 'message'], run: genesis }],
  ['authorize', { needs: ['home', 'exchange'], run: authorize }],
  ['void', { needs: ['home', 'exchange'], run: voidBlock }],
  ['recover', { needs: ['home', 'exchange'], takes: ['pending'], run: recover }],
]);

/** The options given, or undefined unless the command takes them all and misses none. */
function optionsOf({ needs, takes = [] }: Command, args: string[]): Values | undefined {
  const options = Object.fromEntries(
    [...needs, ...takes].map((name) => [name, { type: 'string' as const }]),
  );
  try {
    const { values } = parseArgs({ args, options });
    return needs.every((name) => name in values) ? (values as unknown as Values) : undefined;
  } catch {
    return undefined;
  }
}

/** Runs the command. Returns the exit status: 0 done, 1 stopped or declined, 2 a wrong command. */
export async function main([name, ...args]: string[], io: Io): Promise<number> {
  const command = COMMANDS.get(name);
  const values = command && optionsOf(command, args);
  if (!values) {
    io.print(USAGE);
    return 2;
  }
  try {
    return await command.run(values, io);
  } catch (error) {
    io.print(`Stopped. ${visible((error as Error).message)}`);
    return 1;
  }
}
