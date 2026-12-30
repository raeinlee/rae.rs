// Stage 1 of a publication, its second half (whitepaper §4.6.2, R-PUB-01, R-PUB-05, ADR-0144): the
// candidate. It copies what production may publish out of the store, never opening drafts/, writes
// the documents, and compares their root and the adopted code with the ledger's tip. An equal
// state ends the run. Otherwise the candidate waits in the journal, under its block's height:
//
//   journal/<height>/content/     the sources, as they were when the candidate was prepared
//   journal/<height>/documents/   the published documents
//   journal/<height>/state.json   {v, stage, height, prev, code, root}
//
// It runs in a process that can't reach the network (offline.ts).

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isGenesis } from '../../src/lib/chain/header.ts';
import type { Block } from '../../src/lib/chain/verify.ts';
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
  /**
   * Rehearsed: the site was built from it (rehearse.ts). Authorized: the owner signed its block.
   * Assembled: the site to deploy is ready (assemble.ts).
   */
  stage: 'prepared' | 'rehearsed' | 'authorized' | 'assembled';
  height: number;
  /** The hash of the ledger's tip. */
  prev: string;
  code: string;
  root: string;
  /** The hash of the assembled site (slots.ts), from then on. */
  tree?: string;
}

/** Writes a candidate's state.json, whole or not at all. */
export function writeState(place: string, candidate: Candidate): void {
  const file = join(place, 'state.json');
  writeFileSync(`${file}.new`, JSON.stringify(candidate));
  renameSync(`${file}.new`, file);
}

/** The folder in the store's journal for a block's publication. */
export const placeOf = (store: string, height: number): string =>
  join(store, 'journal', String(height));

/** Prepares the store's next block, or returns undefined when nothing changed since the tip. */
export function prepareCandidate(store: string, code: string, tip: Block): Candidate | undefined {
  const height = tip.header.height + 1;
  const journal = join(store, 'journal');
  const place = placeOf(store, height);
  refuseStarted(place, height);

  const making = join(journal, `${height}.new`);
  mkdirSync(journal, { recursive: true, mode: 0o700 });
  rmSync(making, { recursive: true, force: true });
  try {
    const root = writeCandidate(join(store, CONTENT), making, height);
    // Only a candidate that was never signed can be here (refuseStarted).
    rmSync(place, { recursive: true, force: true });
    if (!isGenesis(tip.header) && tip.header.root === root && tip.header.code === code) {
      return undefined;
    }
    const candidate = { v: 1, stage: 'prepared', height, prev: tip.hash, code, root } as const;
    writeState(making, candidate);
    renameSync(making, place);
    return candidate;
  } finally {
    rmSync(making, { recursive: true, force: true });
  }
}

/** A publication past rehearsing may have a signature: it is resumed or voided, never replaced. */
function refuseStarted(place: string, height: number): void {
  if (!existsSync(place)) return;
  const { stage } = JSON.parse(readFileSync(join(place, 'state.json'), 'utf8'));
  if (stage === 'prepared' || stage === 'rehearsed') return;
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
