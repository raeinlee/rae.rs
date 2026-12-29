// What a post's verification section shows (R-CNT-03, R-CRY-02, R-CRY-11, §4.4.3, ADR-0140): the
// document's content hash, the command that checks it, and, where the build has a chain, the tip's
// height and root with the document's inclusion proof. All of it is read back from the documents
// and the manifest the build wrote. Only a preview build has a chain before the ledger exists (M5,
// ADR-0135), and that one is always the TEST chain.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256Hex } from '../crypto/hash.ts';
import { canonicalUrl } from '../page/meta.ts';
import { parseManifest } from '../snapshot/manifest.ts';
import { CHAIN_ROOT } from './chain.ts';
import { buildMode, DOCUMENTS_ROOT } from './collections.ts';

export interface Snapshot {
  /** True on a TEST chain, which the section must say (R-CRY-03). */
  test: boolean;
  /** The tip's height. */
  height: number;
  root: string;
  /** The document's place among the state's documents, from 0, and their number. */
  index: number;
  size: number;
  /** The inclusion proof's hashes, from the leaf upward. */
  proof: string[];
}

export interface PostProof {
  /** The published document's address from the site's root. */
  path: string;
  /** The content hash. */
  hash: string;
  /** Prints the content hash of the document the site serves. */
  command: string;
  snapshot?: Snapshot;
}

/** Where the manifest puts the document. Stops the build if it isn't there with this hash. */
function placed(cwd: string, path: string, hash: string): Snapshot {
  const file = readFileSync(join(cwd, CHAIN_ROOT, 'manifest.json'));
  const { height, root, documents } = parseManifest(new Uint8Array(file));
  const entry = documents.find((document) => document.path === path && document.hash === hash);
  if (!entry) throw new Error(`${path} is not in the manifest with the hash of its bytes`);
  const { index, proof } = entry;
  return { test: true, height, root, index, size: documents.length, proof };
}

/** What the verification section of the published post `id` shows. */
export function loadPostProof(
  id: string,
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): PostProof {
  const path = `posts/${id}.md`;
  const hash = sha256Hex(new Uint8Array(readFileSync(join(cwd, DOCUMENTS_ROOT, path))));
  const command = `curl -s ${canonicalUrl(`/${path}`)} | sha256sum`;
  const shown = { path: `/${path}`, hash, command };
  return buildMode(env) === 'preview' ? { ...shown, snapshot: placed(cwd, path, hash) } : shown;
}
