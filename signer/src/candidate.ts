// The candidate the Owner account leaves in the exchange folder (whitepaper §4.4.9 steps 2 and 3,
// R-PUB-02). ADR-0153 specifies the folder:
//
//   candidate/candidate.json   the claims: {v, height, tip: {height, H, record}, code}, as JCS
//   candidate/documents/       the documents, at their paths of §4.4.3
//
// Each file is read once, and everything after works on those bytes in memory: the signer's own
// copy. A claim is compared with the signer's history, never believed.

import { join } from 'node:path';
import { type Block, parseRecord } from './block.ts';
import { listFolder, readRegular } from './files.ts';
import { exactFields, hexString, integer, parseStrict } from './jcs.ts';
import { decodeText, documentText, visible } from './text.ts';
import { type Documents, isDocumentPath } from './tree.ts';

const CANDIDATE = 'candidate';
const CLAIMS = 'candidate.json';
const DOCUMENTS = 'documents';

export interface Limits {
  /** Bytes in candidate.json, and in a record handed over by file. */
  claims: number;
  /** Bytes in one document. */
  document: number;
  /** Bytes in all documents. */
  total: number;
  /** The number of documents. */
  count: number;
}

export const LIMITS: Limits = {
  claims: 128 * 1024,
  document: 1024 * 1024,
  total: 64 * 1024 * 1024,
  count: 10_000,
};

export interface Claims {
  /** The height the candidate was built for. */
  height: number;
  /** The newest block of the public ledger. Its signature is not checked yet. */
  tip: Block;
  /** The adopted code. */
  code: string;
}

/** Runs `read`; a failure names the file, with nothing hidden in the name. */
export function naming<T>(name: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new Error(`${visible(name)}: ${(error as Error).message}`);
  }
}

function checkTip(value: unknown): Block {
  const { height, H, record } = exactFields(value, 'tip', ['height', 'H', 'record']);
  if (typeof record !== 'string') throw new Error('tip.record must be a string');
  const block = naming('tip.record', () => parseRecord(record));
  if (height !== block.header.height || H !== block.H) {
    throw new Error('tip.height and tip.H must be those of tip.record');
  }
  return block;
}

function checkClaims(value: unknown): Claims {
  const fields = exactFields(value, 'the file', ['v', 'height', 'tip', 'code']);
  if (fields.v !== 1) throw new Error('v must be the integer 1');
  return {
    height: integer(fields.height, 'height', 1),
    tip: checkTip(fields.tip),
    code: hexString(fields.code, 'code', 40),
  };
}

/** What the candidate in the exchange folder claims. */
export function readClaims(exchange: string): Claims {
  const folder = join(exchange, CANDIDATE);
  const stray = naming(CANDIDATE, () => listFolder(folder)).find(
    (name) => name !== CLAIMS && name !== DOCUMENTS,
  );
  if (stray !== undefined) {
    throw new Error(
      `${CANDIDATE}: must hold ${CLAIMS} and ${DOCUMENTS} only, not ${visible(stray)}`,
    );
  }
  return naming(`${CANDIDATE}/${CLAIMS}`, () =>
    parseStrict(decodeText(readRegular(join(folder, CLAIMS), LIMITS.claims)), checkClaims),
  );
}

/** The candidate's documents. */
export function readDocuments(exchange: string): Documents {
  const name = `${CANDIDATE}/${DOCUMENTS}`;
  const documents = readTree(join(exchange, name), name);
  if (documents.size === 0) throw new Error(`${name}: holds no document`);
  return documents;
}

const FOLDERS = ['posts', 'work', 'log'];

/** Every document in `folder`, which messages call `name`. Anything else in it is refused. */
export function readTree(folder: string, name: string, limits = LIMITS): Documents {
  const paths = naming(name, () => listFolder(folder)).flatMap((entry) =>
    FOLDERS.includes(entry)
      ? naming(`${name}/${entry}`, () => listFolder(join(folder, entry))).map(
          (file) => `${entry}/${file}`,
        )
      : [entry],
  );
  if (paths.length > limits.count) {
    throw new Error(`${name}: holds more than ${limits.count} documents`);
  }
  const documents = new Map<string, Uint8Array>();
  let total = 0;
  for (const path of paths) {
    const bytes = naming(`${name}/${path}`, () => readDocument(folder, path, limits.document));
    total += bytes.length;
    if (total > limits.total) throw new Error(`${name}: holds more than ${limits.total} bytes`);
    documents.set(path, bytes);
  }
  return documents;
}

function readDocument(folder: string, path: string, limit: number): Uint8Array {
  if (!isDocumentPath(path)) throw new Error('is not the path of a published document');
  const bytes = readRegular(join(folder, path), limit);
  documentText(bytes);
  return bytes;
}
