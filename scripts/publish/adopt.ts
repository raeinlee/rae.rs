// Adopting a software version (whitepaper §4.6.4, R-PUB-06, R-PUB-04, ADR-0154). In this order: the
// commit's gauntlet is green, its clean extract is made, the store's private preview is built with
// that code and served, and the owner, having looked at it, says so. Only then is release.json
// written. Whatever stops before that leaves the adopted version as it was.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { main as preview } from '../../src/lib/preview/cli.ts';
import type { Running } from '../../src/lib/preview/server.ts';
import { CODE_REMOTE, requireGreen } from './eligibility.ts';
import { extractOf, installDependencies, makeExtract, type Source, unusable } from './extract.ts';
import { writeRelease } from './resolve.ts';

/** What the owner types to adopt. */
const YES = 'adopt';

/** What adopting does to the world. */
export interface AdoptIo extends Source {
  print(line: string): void;
  /** Throws unless the commit's gauntlet is green. */
  green(sha: string): Promise<void>;
  /** Builds and serves the private preview with the code in `place`; a number when it can't. */
  preview(argv: string[], place: string): Promise<Running | number>;
  /** The line the owner answers, or nothing when there is none. */
  ask(question: string): Promise<string>;
}

/** The line typed after `question`, or nothing when the input ends or Ctrl-C comes first. */
export function askOwner(
  question: string,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<string> {
  const lines = createInterface({ input, output });
  return new Promise((resolve) => {
    lines.once('close', () => resolve(''));
    lines.question(question, (answer) => {
      resolve(answer);
      lines.close();
    });
  });
}

/** The real world: GitHub, the installers, the private preview and the terminal. */
export const adoptIo: Omit<AdoptIo, 'print'> = {
  remote: CODE_REMOTE,
  install: installDependencies,
  green: requireGreen,
  preview,
  ask: askOwner,
};

/** Shows the preview until the owner has answered. Returns whether they adopt. */
async function approved(argv: string[], place: string, sha: string, io: AdoptIo): Promise<boolean> {
  const running = await io.preview(argv, place);
  if (typeof running === 'number') {
    throw new Error(`The private preview did not render with ${sha}: nothing was adopted.`);
  }
  try {
    const question = `Look at the preview. Type "${YES}" to use ${sha} from now on: `;
    return (await io.ask(question)).trim() === YES;
  } finally {
    await running.close();
  }
}

/** Adopts the commit `sha` in the store. Returns the exit status. */
export async function adopt(
  sha: string,
  store: string,
  port: string | undefined,
  io: AdoptIo,
): Promise<number> {
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    io.print('A version is named by its full commit id: 40 lowercase hex characters.');
    return 2;
  }
  if (!existsSync(join(store, 'content'))) throw new Error(`${store} holds no content folder`);
  await io.green(sha);
  const place = makeExtract(store, sha, io);
  io.print(`${sha} is eligible. Its clean extract is ${place}.`);
  const argv = port === undefined ? [store] : [store, '--port', port];
  if (!(await approved(argv, place, sha, io))) {
    io.print('Nothing was adopted.');
    return 1;
  }
  const reason = unusable(extractOf(store, sha), sha);
  if (reason !== undefined) throw new Error(`Nothing was adopted: the extract ${reason}`);
  writeRelease(store, sha);
  io.print(`Adopted ${sha}. The next publication uses it.`);
  return 0;
}
