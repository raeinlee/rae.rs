// TEST blocks for the verification tests, signed with the public TEST seed of whitepaper §4.4.11.
// Nothing here is the owner's. Nonces are found once and written down, so no test waits for
// mining; a wrong one fails the proof of work.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ed25519 } from '@noble/curves/ed25519.js';
import type { Header } from '../../../src/lib/chain/header.ts';
import { blockHash } from '../../../src/lib/chain/mine.ts';
import { recordBytes } from '../../../src/lib/chain/record.ts';
import { signBlockHash } from '../../../src/lib/chain/signature.ts';
import { sha256 } from '../../../src/lib/crypto/hash.ts';
import { bytesToHex } from '../../../src/lib/crypto/hex.ts';
import { buildManifest } from '../../../src/lib/snapshot/manifest.ts';

const TEST_SEED = sha256(new TextEncoder().encode('vpw-test-seed-v1'));
export const TEST_KEY = bytesToHex(ed25519.getPublicKey(TEST_SEED));
/** Another valid public key: RFC 8032's TEST 1. */
const FOREIGN_KEY: string = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../kat/vectors/ed25519-rfc8032.json'), 'utf8'),
).vectors[0].publicKey;

export const seal = (header: Header) =>
  recordBytes(header, signBlockHash(blockHash(header), TEST_SEED));
export const hashOf = (header: Header) => bytesToHex(blockHash(header));

const text = (path: string, body: string) => ({ path, bytes: new TextEncoder().encode(body) });
export const DOCUMENTS = [
  text('log/a.json', '{}'),
  text('posts/b.md', 'TEST b'),
  text('site.json', '{"title":"TEST"}'),
];
export const MANIFEST = buildManifest(2, DOCUMENTS);

const CODE = '12'.repeat(20);
export const GENESIS = {
  v: 1,
  height: 0,
  prev: '0'.repeat(64),
  time: 100,
  msg: 'TEST chain',
  key: TEST_KEY,
  nonce: 17924,
} as const satisfies Header;
/** Another genesis under the same key. */
export const OTHER_GENESIS = { ...GENESIS, msg: 'TEST other chain', nonce: 69255 } as const;
/** A genesis that names a valid key other than the one that signs. */
export const FOREIGN_GENESIS = {
  ...GENESIS,
  key: FOREIGN_KEY,
  nonce: 133099,
} as const;

const next = (previous: Header, nonce: number, fields: object = {}): Header => ({
  v: 1,
  height: previous.height + 1,
  prev: hashOf(previous),
  time: 200,
  root: '00'.repeat(32),
  code: CODE,
  nonce,
  ...fields,
});
export const ONE = next(GENESIS, 74721);
/** Another block 1: a different state, validly signed. */
export const OTHER_ONE = next(GENESIS, 37393, { root: '11'.repeat(32) });
/** The tip: the state MANIFEST describes, at the same time as block 1. */
export const TWO = next(ONE, 4058, { root: MANIFEST.root });
export const TWO_EARLIER = next(ONE, 176010, { root: MANIFEST.root, time: 199 });
/** Block 2 on top of the other block 1. */
export const TWO_ELSEWHERE = next(OTHER_ONE, 57892, { root: MANIFEST.root });
