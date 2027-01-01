// Test helper for the publication gate: a fictional store with a rehearsed candidate in its journal
// (ADR-0144, ADR-0145). The content is the sample site's, no record is signed, and the "build" is a
// stand-in that writes each document's words into its page, so no test here runs Astro.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type Candidate, prepareCandidate, writeState } from '../../scripts/publish/candidate.ts';
import { rehearse } from '../../scripts/publish/rehearse.ts';
import type { Ledger } from '../../scripts/publish/resolve.ts';
import type { Header } from '../../src/lib/chain/header.ts';
import { blockHash, genesisFields } from '../../src/lib/chain/mine.ts';
import { recordBytes } from '../../src/lib/chain/record.ts';
import type { Block } from '../../src/lib/chain/verify.ts';
import { bytesToHex } from '../../src/lib/crypto/hex.ts';
import { buildManifest, manifestBytes } from '../../src/lib/snapshot/manifest.ts';
import { readDocuments } from '../scripts/publication.ts';

export const ROOT = join(import.meta.dirname, '..', '..');
const SAMPLE = join(ROOT, 'tests/fixtures/sample-site');
export const CODE = 'c'.repeat(40);
const genesis = {
  ...genesisFields({ time: 1767225764, msg: 'No real chain.', key: 'ab'.repeat(32) }),
  nonce: 0,
} as Header;
const unsigned = (header: Header) => recordBytes(header, new Uint8Array(64));

export function write(file: string, text: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const html = (text: string) =>
  `<!doctype html><html><body><pre>${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre></body></html>`;

/** Stands in for the build: every document, the manifest, and a page with each document's words. */
export function fakeBuild(place: string): number {
  const site = join(place, 'rehearsal');
  const documents = readDocuments(join(place, 'documents'));
  const { height } = JSON.parse(readFileSync(join(place, 'state.json'), 'utf8'));
  let about = '';
  for (const { path, bytes } of documents) {
    write(join(site, path), bytes);
    const text = new TextDecoder().decode(bytes);
    if (path.startsWith('log/')) about += text;
    if (path.endsWith('.md'))
      write(join(site, path.replace(/\.md$/, ''), 'index.html'), html(text));
    if (path === 'site.json') write(join(site, 'index.html'), html(text));
  }
  for (const page of ['about', 'posts', 'work']) write(join(site, page, 'index.html'), html(about));
  write(join(site, '404.html'), html('none'));
  write(join(site, 'manifest.json'), manifestBytes(buildManifest(height, documents)));
  return 0;
}

export interface TestStore {
  store: string;
  /** The journal folder of the newest publication. */
  place: string;
  candidate: Candidate;
  /** Writes, or changes, a file of the store's content. */
  edit(path: string, change: (text: string) => string): void;
  /** Rehearses the store's content as the next block, after accepting the newest one. */
  next(code?: string): void;
  /** Rehearses the newest block again, after an edit. */
  again(): void;
}

/** A store whose first publication was rehearsed. */
export function testStore(): TestStore {
  const store = join(mkdtempSync(join(tmpdir(), 'publish-gate-')), 'store');
  cpSync(SAMPLE, join(store, 'content'), { recursive: true });
  const headers: Header[] = [genesis];
  const publish = (code: string) => {
    const header = headers.at(-1) as Header;
    const tip: Block = { header, hash: bytesToHex(blockHash(header)) } as Block;
    const ledger = {
      chain: { blocks: [tip] },
      records: headers.map(unsigned),
    } as unknown as Ledger;
    const candidate = prepareCandidate(store, code, tip) as Candidate;
    rehearse(store, candidate, ledger, fakeBuild);
    const { height, root, prev } = candidate;
    Object.assign(made, { candidate, place: join(store, 'journal', String(height)) });
    return { v: 1, height, prev, time: genesis.time + height, nonce: 0, root, code } as Header;
  };
  const made = { store } as TestStore;
  let newest: Header = publish(CODE);
  made.edit = (path, change) => {
    const file = join(store, 'content', path);
    write(file, change(existsSync(file) ? readFileSync(file, 'utf8') : ''));
  };
  made.next = (code = CODE) => {
    writeState(made.place, { ...made.candidate, stage: 'assembled' });
    headers.push(newest);
    newest = publish(code);
  };
  made.again = () => {
    newest = publish(made.candidate.code);
  };
  return made;
}

/** A folder to run a gate from: dist/ holds the store's rehearsed site. */
export function gateRoot(place: string): string {
  const root = mkdtempSync(join(tmpdir(), 'publish-root-'));
  cpSync(join(place, 'rehearsal'), join(root, 'dist'), { recursive: true });
  return root;
}
