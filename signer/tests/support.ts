// What the signer's tests share. Everything here is TEST material: the seed is the public one of
// whitepaper §4.4.11, and every folder is a temporary one.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { afterEach } from 'vitest';
import { jcs } from '../src/jcs.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

/** The public TEST seed (§4.4.11). The only key these tests know. */
export const TEST_SEED = sha256(utf8('vpw-test-seed-v1'));
export const TEST_KEY = bytesToHex(ed25519.getPublicKey(TEST_SEED));

// The worked examples of §4.4.11.
export const GENESIS_H = '0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7';
export const GENESIS_TIME = 1798761600;
export const GENESIS_MSG =
  "TEST genesis for the protocol v1 worked examples. This is not the owner's chain.";
export const GENESIS_SIG =
  'c0852f677a7318d9e146b907dca3456d840f0697f10d9cad3be9f12840df96df4b822c7245063a04211c869473acabe55f92eeaefe30843180c13f2b02633b00';
export const GENESIS_RECORD = `{"header":{"height":0,"key":"${TEST_KEY}","msg":"${GENESIS_MSG}","nonce":460,"prev":"${'0'.repeat(64)}","time":${GENESIS_TIME},"v":1},"sig":"${GENESIS_SIG}"}`;

export const BLOCK_1_H = '00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037';
export const BLOCK_1_TIME = 1798848000;
export const BLOCK_1_ROOT = '8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179';
export const CODE = '3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34';
export const BLOCK_1_RECORD = `{"header":{"code":"${CODE}","height":1,"nonce":104184,"prev":"${GENESIS_H}","root":"${BLOCK_1_ROOT}","time":${BLOCK_1_TIME},"v":1},"sig":"79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab66e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c"}`;

/** The three documents of the worked example. */
export const DOCUMENTS: Record<string, string> = {
  'log/2026-01-test.json':
    '{"date":"2026-01-15","kind":"release","title":"TEST release for the worked example"}',
  'posts/worked-example.md':
    '---\n{"date":"2026-01-20","lang":"en","summary":"A TEST post for the protocol v1 worked examples.","tags":["example","test"],"title":"Worked example"}\n---\n\nHello, chain. This TEST document exists only to show the arithmetic.\n',
  'work/test-entry.md':
    '---\n{"featured":false,"links":[],"order":1,"orgDescriptor":"A TEST organization","orgVisibility":"redacted","outcomes":[],"period":{"start":"2025-01"},"role":"TEST role","stack":["typescript"],"title":"TEST work entry"}\n---\n',
};

/** Documents as bytes, in the order given. */
export const asBytes = (documents: Record<string, string>): Map<string, Uint8Array> =>
  new Map(Object.entries(documents).map(([path, text]) => [path, utf8(text)]));

const made: string[] = [];

/** A new temporary folder, removed after the test. */
export function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'vpw-sign-'));
  made.push(folder);
  return folder;
}

afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** Writes a file, making its folders. */
export function put(file: string, bytes: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

/** The claims of a candidate for block 1 on the worked example's genesis. */
export const CLAIMS_1 = {
  v: 1,
  height: 1,
  tip: { height: 0, H: GENESIS_H, record: GENESIS_RECORD },
  code: CODE,
};

/** Puts a candidate in the exchange folder, in the place of any before it. */
export function putCandidate(
  exchange: string,
  claims: unknown = CLAIMS_1,
  documents: Record<string, string | Uint8Array> = DOCUMENTS,
): void {
  const folder = join(exchange, 'candidate');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, 'documents'), { recursive: true });
  put(join(folder, 'candidate.json'), typeof claims === 'string' ? claims : jcs(claims));
  for (const [path, bytes] of Object.entries(documents))
    put(join(folder, 'documents', path), bytes);
}
