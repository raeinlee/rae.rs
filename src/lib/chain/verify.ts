// Verification (whitepaper §4.4.7): a record, a chain, the website and one document. §4.4.7 is
// the spec; protocol v1 is frozen. Each algorithm returns what it verified, or the first step that
// failed. Steps are codes and reasons are for logs: words a visitor reads come from site.yml.

import { sha256, sha256Hex } from '../crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../crypto/hex.ts';
import { isDocumentPath, type Manifest, parseManifest } from '../snapshot/manifest.ts';
import { leafHash, merkleRoot, verifyInclusion } from '../snapshot/merkle.ts';
import { type Header, isGenesis } from './header.ts';
import { hexString } from './jcs.ts';
import { blockHash, meetsWork } from './mine.ts';
import { parseRecord } from './record.ts';
import { satisfiesPointPredicate, verifyBlockSignature } from './signature.ts';

export type Step =
  // a record or a manifest
  | 'format'
  | 'height'
  | 'work'
  | 'signature'
  // a chain
  | 'genesis'
  | 'key'
  | 'pin'
  | 'prev'
  | 'time'
  // the website or a document
  | 'no-content'
  | 'tip'
  | 'paths'
  | 'root'
  | 'proof'
  | 'document'
  | 'checkpoint';

export interface Failure {
  valid: false;
  step: Step;
  /** The height of the record that failed, when it was one. */
  height?: number;
  reason: string;
}
export type Result<T> = { valid: true; value: T } | Failure;

/** A verified block. */
export interface Block {
  header: Header;
  /** H, as lowercase hex. */
  hash: string;
}
/** A verified chain, from genesis to the tip. */
export interface Chain {
  /** Genesis's hash. */
  genesis: string;
  key: string;
  blocks: Block[];
}
/** The content of `chain.pin.json` (§4.4.6). */
export interface Pin {
  genesis: string;
  key: string;
}
/** A block a visitor saved earlier. */
export interface Checkpoint {
  height: number;
  hash: string;
}
export interface DocumentClaim {
  bytes: Uint8Array;
  path: string;
  index: number;
  /** The number of documents in the state. */
  size: number;
  proof: readonly string[];
  height: number;
}

class StepError extends Error {
  readonly step: Step;
  readonly height: number | undefined;
  constructor(step: Step, reason: string, height?: number) {
    super(reason);
    this.step = step;
    this.height = height;
  }
}

/** Runs an algorithm, turning the step that failed into a Failure. Other errors are bugs. */
function run<T>(algorithm: () => T): Result<T> {
  try {
    return { valid: true, value: algorithm() };
  } catch (error) {
    if (!(error instanceof StepError)) throw error;
    const { step, height, message: reason } = error;
    return { valid: false, step, ...(height === undefined ? {} : { height }), reason };
  }
}

/** Reads untrusted input. Whatever stops the read, even nesting too deep to follow, refuses it. */
function read<T>(parse: () => T, height?: number): T {
  try {
    return parse();
  } catch (error) {
    throw new StepError('format', (error as Error).message, height);
  }
}

/** Verifies a record at a height, under a key. */
export const verifyRecord = (bytes: Uint8Array, height: number, key: Uint8Array): Result<Block> =>
  run(() => checkRecord(bytes, height, key));

function checkRecord(bytes: Uint8Array, height: number, key: Uint8Array): Block {
  const { header, sig } = read(() => parseRecord(bytes), height);
  if (header.height !== height) {
    throw new StepError('height', `the record says height ${header.height}`, height);
  }
  const hash = blockHash(header);
  if (!meetsWork(hash)) {
    throw new StepError('work', 'the hash does not start with 16 zero bits', height);
  }
  if (!verifyBlockSignature(hexToBytes(sig), hash, key)) {
    throw new StepError('signature', "the signature is not the key's over this block", height);
  }
  return { header, hash: bytesToHex(hash) };
}

/** Verifies a chain's records, from genesis to the tip, against the pin when there is one. */
export const verifyChain = (records: readonly Uint8Array[], pin?: Pin): Result<Chain> =>
  run(() => {
    const [first, ...rest] = records;
    if (first === undefined) throw new StepError('genesis', 'the chain has no genesis block', 0);
    const key = genesisKey(first);
    const keyBytes = hexToBytes(key);
    let previous = checkRecord(first, 0, keyBytes);
    const blocks = [previous];
    if (pin && (pin.genesis !== previous.hash || pin.key !== key)) {
      throw new StepError('pin', 'genesis or its key is not the pinned one', 0);
    }
    for (const [i, record] of rest.entries()) {
      const block = checkRecord(record, i + 1, keyBytes);
      checkLink(previous, block);
      blocks.push(block);
      previous = block;
    }
    return { genesis: (blocks[0] as Block).hash, key, blocks };
  });

/** The key a genesis record names, which must satisfy the point predicate. */
function genesisKey(record: Uint8Array): string {
  const { header } = read(() => parseRecord(record), 0);
  if (!isGenesis(header)) {
    throw new StepError('genesis', 'the first record is not a genesis block', 0);
  }
  if (!satisfiesPointPredicate(hexToBytes(header.key))) {
    throw new StepError('key', "genesis's key is not a usable public key", 0);
  }
  return header.key;
}

function checkLink(previous: Block, { header }: Block): void {
  const { height } = previous.header;
  if (header.prev !== previous.hash) {
    throw new StepError('prev', `prev is not the hash of block ${height}`, header.height);
  }
  if (header.time < previous.header.time) {
    throw new StepError('time', `time is earlier than in block ${height}`, header.height);
  }
}

/** Whether two records are different and both valid at one height: equivocation, to be reported. */
export const isEquivocation = (a: Uint8Array, b: Uint8Array, height: number, key: Uint8Array) =>
  bytesToHex(a) !== bytesToHex(b) &&
  [a, b].every((record) => verifyRecord(record, height, key).valid);

/** Verifies the website: `/manifest.json` and the documents served at their paths. */
export const verifyWebsite = (
  chain: Chain,
  manifestBytes: Uint8Array,
  served: ReadonlyMap<string, Uint8Array>,
): Result<Manifest> =>
  run(() => {
    const { header } = chain.blocks.at(-1) as Block;
    if (isGenesis(header)) {
      throw new StepError(
        'no-content',
        'the chain holds only its genesis, which commits no content',
      );
    }
    const manifest = read(() => parseManifest(manifestBytes));
    if (manifest.height !== header.height || manifest.root !== header.root) {
      throw new StepError('tip', "the manifest's height or root is not the tip's");
    }
    checkPaths(manifest);
    checkTree(manifest);
    checkServed(manifest, served);
    return manifest;
  });

/** The paths follow the grammar, in byte order, each once, with indices from 0. */
function checkPaths({ documents }: Manifest): void {
  for (const [i, { path, index }] of documents.entries()) {
    if (!isDocumentPath(path)) throw new StepError('paths', `${path} is not a document path`);
    const previous = documents[i - 1];
    // Paths are ASCII, so comparing the text compares the bytes.
    if (index !== i || (previous && path <= previous.path)) {
      throw new StepError('paths', `${path} is out of order`);
    }
  }
}

/** The leaves give the root, and each entry's proof checks against it. */
function checkTree({ documents, root }: Manifest): void {
  const leaves = documents.map(({ hash, path }) => leafHash(hexToBytes(hash), path));
  if (bytesToHex(merkleRoot(leaves)) !== root) {
    throw new StepError('root', "the documents listed do not give the tip's root");
  }
  for (const [index, { path, proof }] of documents.entries()) {
    const leaf = leaves[index] as Uint8Array;
    if (!provesLeaf({ index, size: documents.length, proof }, leaf, root)) {
      throw new StepError('proof', `the proof of ${path} does not check`);
    }
  }
}

function checkServed({ documents }: Manifest, served: ReadonlyMap<string, Uint8Array>): void {
  for (const { path, hash } of documents) {
    const bytes = served.get(path);
    if (bytes === undefined) throw new StepError('document', `${path} was not served`);
    if (sha256Hex(bytes) !== hash) {
      throw new StepError('document', `${path} is not the document the chain commits to`);
    }
  }
}

const provesLeaf = (
  { index, size, proof }: Pick<DocumentClaim, 'index' | 'size' | 'proof'>,
  leaf: Uint8Array,
  root: string,
) => verifyInclusion({ index, size, leaf, proof: proof.map(hexToBytes), root: hexToBytes(root) });

/**
 * Verifies one document against the block at its height on a verified chain, which must also hold
 * the checkpoint, when the visitor kept one. Returns that block.
 */
export const verifyDocument = (
  chain: Chain,
  claim: DocumentClaim,
  checkpoint?: Checkpoint,
): Result<Block> =>
  run(() => {
    const block = chain.blocks[claim.height];
    if (!block) throw new StepError('height', `the chain has no block ${claim.height}`);
    const { header } = block;
    if (isGenesis(header)) throw new StepError('no-content', 'genesis commits no content');
    read(() => claim.proof.forEach((hash, i) => void hexString(hash, `proof[${i}]`, 64)));
    if (!provesLeaf(claim, leafHash(sha256(claim.bytes), claim.path), header.root)) {
      throw new StepError('proof', `the proof does not check against block ${claim.height}`);
    }
    if (checkpoint) heldBlock(chain, checkpoint);
    return block;
  });

/** Verifies that a verified chain still holds the block a visitor kept. Returns that block. */
export const verifyCheckpoint = (chain: Chain, checkpoint: Checkpoint): Result<Block> =>
  run(() => heldBlock(chain, checkpoint));

function heldBlock({ blocks }: Chain, { height, hash }: Checkpoint): Block {
  const block = blocks[height];
  if (block?.hash !== hash) {
    throw new StepError('checkpoint', `block ${height} is not the one the checkpoint kept`);
  }
  return block;
}
