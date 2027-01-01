// `vpw-sign init` (whitepaper §2.5, ADR-0153): a new key, and the empty history that says it has
// signed nothing yet. A key restored from its backup has no history, which is a loss (§4.4.9).

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createDurably } from './durable.ts';
import { HISTORY } from './history.ts';
import { checkHome, openKey, SEED, saveSeed } from './key.ts';
import type { Folders, Io } from './seal.ts';

/** Makes the seed and the history in the signer's home. Returns the exit status. */
export async function init({ home }: Pick<Folders, 'home'>, io: Io): Promise<number> {
  checkHome(home);
  for (const name of [SEED, HISTORY]) {
    if (existsSync(join(home, name))) {
      throw new Error(`${name} is already there: this account has a key or a history`);
    }
  }
  saveSeed(home, io.newSeed());
  createDurably(join(home, HISTORY), '');
  io.print(`The public key is ${openKey(home).publicKey}`);
  io.print(
    `The seed is in ${join(home, SEED)}. Nothing shows it. Back it up offline now, from this account.`,
  );
  return 0;
}
