// The real terminal, clock and source of chance (ADR-0153). An approval is typed at a terminal:
// with a pipe on either side, the owner may not have seen what they approve.

import { createInterface } from 'node:readline';
import { ed25519 } from '@noble/curves/ed25519.js';
import { main } from './cli.ts';
import type { Io } from './seal.ts';

/** The part of `process` the program uses. */
export interface Process {
  stdin: NodeJS.ReadableStream & { isTTY?: boolean };
  stdout: NodeJS.WritableStream & { isTTY?: boolean };
  argv: string[];
  exitCode?: number | string | null | undefined;
}

export function terminalIo({ stdin, stdout }: Pick<Process, 'stdin' | 'stdout'>): Io {
  return {
    print: (line) => void stdout.write(`${line}\n`),
    ask: async (question) => {
      if (!stdin.isTTY || !stdout.isTTY) {
        throw new Error('An approval is typed at a terminal, never piped');
      }
      const lines = createInterface({ input: stdin, output: stdout });
      return new Promise((resolve, reject) => {
        lines.once('close', () => reject(new Error('The terminal closed before an answer')));
        lines.question(question, (answer) => {
          resolve(answer);
          lines.close();
        });
      });
    },
    now: () => Math.floor(Date.now() / 1000),
    newSeed: ed25519.utils.randomSecretKey,
  };
}

/** Runs the command line of `proc` and sets its exit status. */
export async function run(proc: Process): Promise<void> {
  proc.exitCode = await main(proc.argv.slice(2), terminalIo(proc));
}
