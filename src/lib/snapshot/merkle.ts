// The snapshot tree (whitepaper §4.4.3): leaves that bind a document's bytes to its path, the
// RFC 6962 root over them, and inclusion proofs. §4.4.3 is the spec; protocol v1 is frozen.

import { concatBytes } from '@noble/hashes/utils.js';
import { sha256 } from '../crypto/hash.ts';
import { bytesToHex } from '../crypto/hex.ts';

const LEAF = Uint8Array.of(0);
const NODE = Uint8Array.of(1);
const HASH_BYTES = 32;

const nodeHash = (left: Uint8Array, right: Uint8Array) => sha256(concatBytes(NODE, left, right));

/** The leaf of a document: `SHA-256(0x00 ‖ contentHash ‖ UTF-8(path))`. */
export function leafHash(contentHash: Uint8Array, path: string): Uint8Array {
  if (contentHash.length !== HASH_BYTES) {
    throw new RangeError(`a content hash is ${HASH_BYTES} bytes, not ${contentHash.length}`);
  }
  return sha256(concatBytes(LEAF, contentHash, new TextEncoder().encode(path)));
}

/** Where a tree of n > 1 leaves splits: the largest power of two less than n. */
const splitAt = (n: number) => 2 ** (31 - Math.clz32(n - 1));

/** The root over the leaves, in order: RFC 6962's MTH, with the leaves already hashed. */
export function merkleRoot(leaves: readonly Uint8Array[]): Uint8Array {
  const [first] = leaves;
  if (first === undefined) return sha256(new Uint8Array());
  if (leaves.length === 1) return first;
  const k = splitAt(leaves.length);
  return nodeHash(merkleRoot(leaves.slice(0, k)), merkleRoot(leaves.slice(k)));
}

/** The inclusion proof of the leaf at `index`: RFC 6962's PATH, from the leaf upward. */
export function inclusionProof(leaves: readonly Uint8Array[], index: number): Uint8Array[] {
  if (leaves[index] === undefined) {
    throw new RangeError(`there is no leaf ${index} among ${leaves.length}`);
  }
  if (leaves.length === 1) return [];
  const k = splitAt(leaves.length);
  const left = leaves.slice(0, k);
  const right = leaves.slice(k);
  return index < k
    ? [...inclusionProof(left, index), merkleRoot(right)]
    : [...inclusionProof(right, index - k), merkleRoot(left)];
}

export interface InclusionClaim {
  index: number;
  /** The number of leaves in the tree. */
  size: number;
  leaf: Uint8Array;
  proof: readonly Uint8Array[];
  root: Uint8Array;
}

/**
 * Whether the proof shows that `leaf` is at `index` in the tree with this size and root
 * (RFC 9162 §2.1.3.2). Division rather than shifts, which would cut an index to 32 bits.
 */
export function verifyInclusion(claim: InclusionClaim): boolean {
  if (!isWellFormed(claim)) return false;
  const { index, size, leaf, proof, root } = claim;
  let place = { fn: index, sn: size - 1 };
  let r = leaf;
  for (const p of proof) {
    if (place.sn === 0) return false;
    if (place.fn % 2 === 1 || place.fn === place.sn) {
      r = nodeHash(p, r);
      place = skipLoneLevels(place);
    } else {
      r = nodeHash(r, p);
    }
    place = up(place);
  }
  return place.sn === 0 && bytesToHex(r) === bytesToHex(root);
}

/** An index inside the tree, and hashes of a hash's length: an empty leaf is no leaf. */
const isWellFormed = ({ index, size, leaf, proof }: InclusionClaim) =>
  Number.isInteger(index) &&
  index >= 0 &&
  index < size &&
  [leaf, ...proof].every((hash) => hash.length === HASH_BYTES);

interface Place {
  fn: number;
  sn: number;
}

const up = ({ fn, sn }: Place): Place => ({ fn: Math.floor(fn / 2), sn: Math.floor(sn / 2) });

/**
 * Past the levels where the last node has no sibling and is carried up unchanged. fn is never 0
 * here (it is odd, or equal to an sn that isn't 0), so the spec's check for that is left out.
 */
function skipLoneLevels(place: Place): Place {
  let at = place;
  while (at.fn % 2 === 0) at = up(at);
  return at;
}
