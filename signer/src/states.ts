// The signer's own copies of the documents of the last accepted block and of the pending one
// (whitepaper §4.4.9 step 6), in `states/<H>/`. A copy counts only if its root is the block's.

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Block, isGenesis } from './block.ts';
import { readTree } from './candidate.ts';
import { type Documents, rootOf } from './tree.ts';

const STATES = 'states';
const placeOf = (home: string, H: string) => join(home, STATES, H);

/** Keeps a block's documents. A copy that a crash cut short fails its root check later. */
export function saveState(home: string, H: string, documents: Documents): void {
  for (const [path, bytes] of documents) {
    const file = join(placeOf(home, H), path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
}

/** The block's documents, or undefined when there is no faithful copy. Genesis has none. */
export function loadState(home: string, { header, H }: Block): Documents | undefined {
  if (isGenesis(header)) return new Map();
  try {
    const documents = readTree(placeOf(home, H), H);
    return rootOf(documents) === header.root ? documents : undefined;
  } catch {
    return undefined;
  }
}

/** Removes every copy but those of these blocks. */
export function keepStates(home: string, blocks: (Block | undefined)[]): void {
  const kept = blocks.map((block) => block?.H);
  const folder = join(home, STATES);
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder)) {
    if (!kept.includes(name)) rmSync(join(folder, name), { recursive: true });
  }
}
