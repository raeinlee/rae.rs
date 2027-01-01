// What the publish profile checks: a rehearsed publication in the owner's store. Owner-controlled
// (whitepaper §4.6.2, §6.1, "The publication gate"; ADR-0152).
//
// Engineering gates check the repository and its dist/. Under `gates/run.mjs --profile publish`, the
// same scripts check one candidate instead: the journal folder $PUBLICATION names,
// <store>/journal/<height>/ (ADR-0144, ADR-0145). Only that profile reads the variable, so setting
// it can't change an engineering run. publish-gate.ts starts the profile.

import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { Candidate } from '../../scripts/publish/candidate.ts';
import type { Header, OrdinaryHeader } from '../../src/lib/chain/header.ts';
import { isGenesis } from '../../src/lib/chain/header.ts';
import { blockHash } from '../../src/lib/chain/mine.ts';
import { parseRecord } from '../../src/lib/chain/record.ts';
import type { Block } from '../../src/lib/chain/verify.ts';
import { bytesToHex } from '../../src/lib/crypto/hex.ts';
import type { ProjectedDocument } from '../../src/lib/snapshot/document.ts';
import { buildManifest, isDocumentPath } from '../../src/lib/snapshot/manifest.ts';
import { filesIn } from './routes.ts';

export const PUBLISH_PROFILE = 'publish';
/** Names the journal folder to check, in the publish profile only. */
export const PUBLICATION = 'PUBLICATION';

export interface Publication {
  /** The journal folder, <store>/journal/<height>. */
  place: string;
  store: string;
  candidate: Candidate;
}

/** What a rehearsal leaves in the journal (ADR-0144, ADR-0145). */
const PARTS = ['content', 'documents', 'ledger', 'rehearsal'];

/** The rehearsed publication in `folder`, or an error saying why it isn't one. */
export function readPublication(folder: string): Publication {
  const place = resolve(folder);
  const refuse = (reason: string): never => {
    throw new Error(`${place} is not a rehearsed publication: ${reason}.`);
  };
  const file = join(place, 'state.json');
  if (!existsSync(file)) return refuse(`there is no ${file}`);
  const candidate = JSON.parse(readFileSync(file, 'utf8')) as Candidate;
  if (candidate.stage !== 'rehearsed') refuse(`its stage is ${candidate.stage}`);
  if (basename(place) !== String(candidate.height)) refuse(`it is block ${candidate.height}`);
  const missing = PARTS.find((part) => !existsSync(join(place, part)));
  if (missing !== undefined) refuse(`it has no ${missing}/`);
  return { place, store: resolve(place, '..', '..'), candidate };
}

/** The publication a gate must check, or undefined outside the publish profile. */
export function publicationIn(env: NodeJS.ProcessEnv): Publication | undefined {
  if (env.GAUNTLET_PROFILE !== PUBLISH_PROFILE) return undefined;
  const place = env[PUBLICATION];
  if (!place) {
    throw new Error(`The publish profile needs ${PUBLICATION}: run gates/scripts/publish-gate.ts.`);
  }
  return readPublication(place);
}

/** The documents in a folder, by their path in it; none when there is no such folder. */
export function readDocuments(folder: string): ProjectedDocument[] {
  if (!existsSync(folder)) return [];
  const read = (path: string) => new Uint8Array(readFileSync(join(folder, path)));
  return filesIn(folder).map((path) => ({ path, bytes: read(path) }));
}

/** The block before the candidate's: the ledger's tip when it was prepared. */
export function previousBlock({ place, candidate }: Publication): Block {
  const file = join(place, 'ledger', `${candidate.height - 1}.json`);
  const header: Header = parseRecord(new Uint8Array(readFileSync(file))).header;
  return { header, hash: bytesToHex(blockHash(header)) };
}

/** The documents the block `header` commits to, from its own journal folder, if that still has them. */
function previousDocuments({ store }: Publication, header: OrdinaryHeader) {
  const folder = join(store, 'journal', String(header.height), 'documents');
  const documents = readDocuments(folder).filter(({ path }) => isDocumentPath(path));
  if (documents.length === 0) return undefined;
  return buildManifest(header.height, documents).root === header.root ? documents : undefined;
}

export interface Unchanged {
  /** Pages in dist/ that this publication leaves as they were. */
  files: Set<string>;
  /** Why every page counts as changed, when it does. */
  every: string | undefined;
}

/**
 * The pages this publication leaves as they were (Q12): a post's or work entry's own page, when its
 * document, site.json and the code are those of the block before. Any other page counts as changed,
 * and so does every page when the block before can't be compared with.
 */
export function unchangedPages(publication: Publication): Unchanged {
  const everyPage = (every: string) => ({ files: new Set<string>(), every });
  const { place, candidate } = publication;
  const { header } = previousBlock(publication);
  if (isGenesis(header)) return everyPage('this is the first publication');
  if (header.code !== candidate.code) return everyPage('the code changed');
  const before = previousDocuments(publication, header);
  if (!before)
    return everyPage(`the journal does not hold the documents of block ${header.height}`);
  const bytes = new Map(before.map((d) => [d.path, d.bytes]));
  const same = readDocuments(join(place, 'documents'))
    .filter((d) => Buffer.from(d.bytes).equals(bytes.get(d.path) ?? new Uint8Array()))
    .map((d) => d.path);
  if (!same.includes('site.json')) return everyPage('site.json changed');
  const files = same
    .filter((path) => path.endsWith('.md'))
    .map((path) => path.replace(/\.md$/, '/index.html'));
  return { files: new Set(files), every: undefined };
}
