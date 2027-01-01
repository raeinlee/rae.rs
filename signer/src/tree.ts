// A state's documents: the paths they may have, and their root (whitepaper §4.4.3). The grammar
// has no path for a draft.

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';

/** A state: each document's bytes, by path. */
export type Documents = ReadonlyMap<string, Uint8Array>;

const ID = '[a-z0-9]+(?:-[a-z0-9]+)*';
const PATH = new RegExp(`^(?:site\\.json|(?:posts|work)/${ID}\\.md|log/${ID}\\.json)$`);

export const isDocumentPath = (path: string): boolean => PATH.test(path);

const LEAF = Uint8Array.of(0);
const NODE = Uint8Array.of(1);

const leafOf = (path: string, bytes: Uint8Array) =>
  sha256(concatBytes(LEAF, sha256(bytes), utf8ToBytes(path)));

/** RFC 6962's MTH over the leaves, in order. */
function treeHash(leaves: Uint8Array[]): Uint8Array {
  const [first, second] = leaves;
  if (first === undefined) return sha256(new Uint8Array());
  if (second === undefined) return first;
  // The largest power of two less than the number of leaves.
  const k = 2 ** (31 - Math.clz32(leaves.length - 1));
  return sha256(concatBytes(NODE, treeHash(leaves.slice(0, k)), treeHash(leaves.slice(k))));
}

/** The documents' paths in byte order: paths are ASCII, so the default order is that one. */
export const pathsOf = (documents: Documents): string[] => [...documents.keys()].sort();

/** The state's root, in hex. */
export const rootOf = (documents: Documents): string =>
  bytesToHex(
    treeHash(pathsOf(documents).map((path) => leafOf(path, documents.get(path) as Uint8Array))),
  );
