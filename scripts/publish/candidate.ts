// Stage 1 of a publication, its second half (whitepaper §4.6.2, R-PUB-01, R-PUB-05, ADR-0144): the
// candidate. It copies what production may publish out of the store, never opening drafts/, writes
// the documents, and compares their root and the adopted code with the ledger's tip. An equal
// state ends the run. Otherwise the candidate waits in the journal, under its block's height:
//
//   journal/<height>/content/     the sources, as they were when the candidate was prepared
//   journal/<height>/documents/   the published documents
//   journal/<height>/state.json   {v, stage, height, prev, code, root}

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isGenesis } from '../../src/lib/chain/header.ts';
import type { Block, Chain } from '../../src/lib/chain/verify.ts';
import { writeDocuments } from '../../src/lib/content/build.ts';
import { MOCK_TREE } from '../../src/lib/content/collections.ts';
import { PreparationError, prepare } from '../../src/lib/content/prepare.ts';
import { missingSite, SITE_FILE } from '../../src/lib/content/site.ts';
import { buildManifest } from '../../src/lib/snapshot/manifest.ts';
import { ProjectionError } from '../../src/lib/snapshot/project.ts';

const CONTENT = 'content';

/** A publication's state.json. Later stages add theirs. */
export interface Candidate {
  v: 1;
  stage: 'prepared';
  height: number;
  /** The hash of the ledger's tip. */
  prev: string;
  code: string;
  root: string;
}

/** Prepares the store's next block, or returns undefined when nothing changed since the tip. */
export function prepareCandidate(store: string, code: string, chain: Chain): Candidate | undefined {
  const tip = chain.blocks.at(-1) as Block;
  const height = tip.header.height + 1;
  const journal = join(store, 'journal');
  const place = join(journal, String(height));
  refuseStarted(place, height);

  const making = join(journal, `${height}.new`);
  mkdirSync(journal, { recursive: true, mode: 0o700 });
  rmSync(making, { recursive: true, force: true });
  try {
    const root = writeCandidate(join(store, CONTENT), making, height);
    // Only a candidate that was prepared and never signed can be here (refuseStarted).
    rmSync(place, { recursive: true, force: true });
    if (!isGenesis(tip.header) && tip.header.root === root && tip.header.code === code) {
      return undefined;
    }
    const candidate = { v: 1, stage: 'prepared', height, prev: tip.hash, code, root } as const;
    writeFileSync(join(making, 'state.json'), JSON.stringify(candidate));
    renameSync(making, place);
    return candidate;
  } finally {
    rmSync(making, { recursive: true, force: true });
  }
}

/** A publication past preparing may have a signature: it is resumed or voided, never replaced. */
function refuseStarted(place: string, height: number): void {
  if (!existsSync(place)) return;
  const { stage } = JSON.parse(readFileSync(join(place, 'state.json'), 'utf8'));
  if (stage === 'prepared') return;
  throw new Error(`Block ${height} is already ${stage}: finish or void it first`);
}

/** Copies the sources and writes their documents under `making`. Returns the state's root. */
function writeCandidate(tree: string, making: string, height: number): string {
  const target = join(making, CONTENT);
  try {
    const paths = prepare({ mode: 'production', tree, mock: MOCK_TREE, target });
    if (!paths.includes(SITE_FILE)) throw missingSite(`${CONTENT}/${SITE_FILE}`);
    const env = { SITE_ENV: 'production', CONTENT_ROOT: CONTENT };
    const documents = writeDocuments(target, paths, join(making, 'documents'), env);
    return buildManifest(height, documents).root;
  } catch (error) {
    if (error instanceof PreparationError || error instanceof ProjectionError) {
      throw new Error(`${CONTENT}/${error.message}`);
    }
    throw error;
  }
}
