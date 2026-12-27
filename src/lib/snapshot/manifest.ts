// The manifest of a state (whitepaper §4.4.3): every document's path, content hash, index and
// inclusion proof, under the state's root. Parsing checks the manifest's form; whether it matches
// a block and the served documents is for verification to check (§4.4.7).

import {
  exactFields,
  FormatError,
  hexString,
  integer,
  jcsBytes,
  parseStrict,
} from '../chain/jcs.ts';
import { sha256 } from '../crypto/hash.ts';
import { bytesToHex } from '../crypto/hex.ts';
import type { ProjectedDocument } from './document.ts';
import { inclusionProof, leafHash, merkleRoot } from './merkle.ts';

export interface ManifestEntry {
  path: string;
  /** The content hash: SHA-256 of the document's bytes. */
  hash: string;
  index: number;
  proof: string[];
}

export interface Manifest {
  v: 1;
  height: number;
  root: string;
  documents: ManifestEntry[];
}

const ID = '[a-z0-9]+(?:-[a-z0-9]+)*';
const DOCUMENT_PATH = new RegExp(`^(?:site\\.json|(?:posts|work)/${ID}\\.md|log/${ID}\\.json)$`);

/** Whether the path is one a document of a state can have. */
export const isDocumentPath = (path: string): boolean => DOCUMENT_PATH.test(path);

/** The manifest of the state made of these documents, given in any order, at this height. */
export function buildManifest(height: number, documents: readonly ProjectedDocument[]): Manifest {
  const byPath = new Map<string, Uint8Array>();
  for (const { path, bytes } of documents) {
    if (!isDocumentPath(path)) throw new FormatError(`${path} is not a document path`);
    if (byPath.has(path)) throw new FormatError(`${path} is given twice`);
    byPath.set(path, sha256(bytes));
  }
  // Paths are ASCII, so the default sort is by their bytes.
  const paths = [...byPath.keys()].sort();
  const hashes = paths.map((path) => byPath.get(path) as Uint8Array);
  const leaves = paths.map((path, i) => leafHash(hashes[i] as Uint8Array, path));
  return {
    v: 1,
    height,
    root: bytesToHex(merkleRoot(leaves)),
    documents: paths.map((path, index) => ({
      path,
      hash: bytesToHex(hashes[index] as Uint8Array),
      index,
      proof: inclusionProof(leaves, index).map(bytesToHex),
    })),
  };
}

/** The bytes of `/manifest.json`. */
export const manifestBytes = (manifest: Manifest): Uint8Array => jcsBytes(manifest);

/** Parses `/manifest.json` strictly (§4.4.1), or throws a FormatError. */
export const parseManifest = (bytes: Uint8Array): Manifest => parseStrict(bytes, checkManifest);

function checkManifest(value: unknown): Manifest {
  const fields = exactFields(value, 'manifest', ['v', 'height', 'root', 'documents']);
  if (fields.v !== 1) throw new FormatError('manifest.v must be the integer 1');
  integer(fields.height, 'manifest.height');
  hexString(fields.root, 'manifest.root', 64);
  list(fields.documents, 'manifest.documents').forEach(checkEntry);
  return fields as unknown as Manifest;
}

function checkEntry(value: unknown, i: number): void {
  const name = `manifest.documents[${i}]`;
  const { path, hash, index, proof } = exactFields(value, name, ['path', 'hash', 'index', 'proof']);
  if (typeof path !== 'string') throw new FormatError(`${name}.path must be a string`);
  hexString(hash, `${name}.hash`, 64);
  integer(index, `${name}.index`);
  list(proof, `${name}.proof`).forEach((step, j) => {
    hexString(step, `${name}.proof[${j}]`, 64);
  });
}

function list(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) throw new FormatError(`${name} must be a list`);
  return value;
}
