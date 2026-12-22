// Known-answer tests: block signatures and the point predicate (whitepaper §4.4.2, D-27; G-KAT).
//
// - The worked examples of §4.4.11, signed with its public TEST seed.
// - vectors/wycheproof/ed25519_test.json.txt: Wycheproof's Ed25519 vectors, byte for byte, from
//   github.com/C2SP/wycheproof, testvectors_v1/ed25519_test.json at commit
//   cb2308fa39a7451e03405ef4796d62dc9924d82d (Apache-2.0, LICENSE beside it). The .txt suffix
//   keeps the formatter away from them.
// - vectors/ed25519-edge-cases.json: small-order, mixed-order, non-canonical and torsion cases for
//   the key and for R, which no public set covers (ADR-0117). Data, so that the reference verifier
//   can judge the same cases (R-CRY-18).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import {
  blockMessage,
  satisfiesPointPredicate,
  signBlockHash,
  verifyBlockSignature,
  verifySignature,
} from '../../src/lib/chain/signature.ts';
import { sha256, sha256Hex } from '../../src/lib/crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';

const read = (name: string) => readFileSync(join(import.meta.dirname, 'vectors', name));

const TEST_SEED = sha256(new TextEncoder().encode('vpw-test-seed-v1'));
const TEST_KEY = hexToBytes('3fb130ce3e1d2807bcbe9aa3dd4e9108115bfef5089e0896d0f30bd7b4e26147');

describe('the worked examples, §4.4.11', () => {
  const blocks = [
    {
      name: 'genesis',
      hash: '0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7',
      sig: 'c0852f677a7318d9e146b907dca3456d840f0697f10d9cad3be9f12840df96df4b822c7245063a04211c869473acabe55f92eeaefe30843180c13f2b02633b00',
    },
    {
      name: 'block 1',
      hash: '00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037',
      sig: '79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab66e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c',
    },
  ];

  it('derives the TEST public key, which satisfies the point predicate', () => {
    expect(ed25519.getPublicKey(TEST_SEED)).toEqual(TEST_KEY);
    expect(satisfiesPointPredicate(TEST_KEY)).toBe(true);
  });

  it.each(blocks)('signs and verifies $name', ({ hash, sig }) => {
    const h = hexToBytes(hash);
    expect(bytesToHex(blockMessage(h))).toBe(`7670772d626c6f636b2d76310a${hash}`);
    expect(bytesToHex(signBlockHash(h, TEST_SEED))).toBe(sig);
    expect(verifyBlockSignature(hexToBytes(sig), h, TEST_KEY)).toBe(true);
  });
});

interface WycheproofGroup {
  publicKey: { pk: string };
  tests: { tcId: number; flags: string[]; msg: string; sig: string; result: string }[];
}

describe('Wycheproof, Ed25519', () => {
  const file = read('wycheproof/ed25519_test.json.txt');
  const { testGroups } = JSON.parse(file.toString('utf8')) as { testGroups: WycheproofGroup[] };
  const cases = testGroups.flatMap((g) => g.tests.map((t) => ({ ...t, pk: g.publicKey.pk })));

  it('is the published file, with its 210 cases', () => {
    expect(sha256Hex(file)).toBe(
      'ea80ffebac085e21cb9d3e903e7fa2b448d96702da5b31f061d0b83b430b74b3',
    );
    expect(cases).toHaveLength(210);
  });

  // Wycheproof leaves small-order and mixed-order keys to each verifier ("acceptable"). The point
  // predicate rejects them all, so only "valid" is valid here.
  it.each(cases)('case $tcId ($flags, $result)', ({ pk, msg, sig, result }) => {
    const verdict = verifySignature(hexToBytes(sig), hexToBytes(msg), hexToBytes(pk));
    expect(verdict).toBe(result === 'valid');
  });
});

interface EdgeCases {
  hash: string;
  points: { name: string; bytes: string; valid: boolean }[];
  signatures: { name: string; A: string; sig: string; valid: boolean; libraryDefault: boolean }[];
}

describe('Ed25519 edge cases, D-27', () => {
  const { hash, points, signatures } = JSON.parse(
    read('ed25519-edge-cases.json').toString('utf8'),
  ) as EdgeCases;

  it.each(points)('point: $name', ({ bytes, valid }) => {
    expect(satisfiesPointPredicate(hexToBytes(bytes))).toBe(valid);
  });

  it.each(signatures)('signature: $name', ({ A, sig, valid, libraryDefault }) => {
    const [s, h, key] = [hexToBytes(sig), hexToBytes(hash), hexToBytes(A)];
    // The library's default, ZIP-215 without the predicate, accepts most of these. That is what
    // makes them worth keeping.
    expect(ed25519.verify(s, blockMessage(h), key)).toBe(libraryDefault);
    expect(verifyBlockSignature(s, h, key)).toBe(valid);
  });
});
