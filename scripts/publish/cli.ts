// `pnpm vpw publish <store> --ledger <repository>` (R-PUB-01, §4.6.2, ADR-0144), the owner's
// command. So far it runs stage 1, resolve and prepare; S5.2 to S5.5 add the others. Exit status:
// 0 when there is nothing to publish, 1 when the run stopped, 2 for a wrong command.

import { resolve } from 'node:path';
import { prepareCandidate } from './candidate.ts';
import { readChain, readPin, readRelease } from './resolve.ts';

export const USAGE = 'Usage: pnpm vpw publish <store> --ledger <repository>';

type Print = (line: string) => void;

/** The store and ledger in `argv`, or undefined when it holds anything else. */
function parse(argv: string[]): { store: string; ledger: string } | undefined {
  const [command, store, flag, ledger, ...extra] = argv;
  if (command !== 'publish' || flag !== '--ledger' || extra.length > 0) return undefined;
  if (store === undefined || ledger === undefined) return undefined;
  return { store, ledger };
}

/** Runs the command from the code at `cwd`; returns the exit status. */
export function main(argv: string[], cwd: string, print: Print): number {
  const args = parse(argv);
  if (!args) {
    print(USAGE);
    return 2;
  }
  try {
    const store = resolve(cwd, args.store);
    const code = readRelease(store);
    const chain = readChain(args.ledger, readPin(cwd));
    const candidate = prepareCandidate(store, code, chain);
    if (!candidate) {
      print(`Nothing to publish: content and code equal block ${chain.blocks.length - 1}.`);
      return 0;
    }
    print(`Prepared block ${candidate.height}, root ${candidate.root}.`);
    print('Nothing was published: the rehearsal and the later stages are not built yet.');
  } catch (error) {
    print((error as Error).message);
  }
  return 1;
}

/** Runs the command and sets `proc`'s exit status. */
export function run(
  argv: string[],
  cwd: string,
  print: Print,
  proc: { exitCode?: number | string | null | undefined },
): void {
  proc.exitCode = main(argv, cwd, print);
}
