// Mining, signing and checking a block (whitepaper §4.4.2, §4.4.7, R-CRY-04, R-CRY-13), against the
// worked examples of §4.4.11.

import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { describe, expect, it } from 'vitest';
import { type Block, parseRecord } from '../src/block.ts';
import { jcs } from '../src/jcs.ts';
import { mine } from '../src/mine.ts';
import { checkBlock, isUsablePoint, signHash, verifySignature } from '../src/signature.ts';
import {
  BLOCK_1_H,
  BLOCK_1_RECORD,
  GENESIS_H,
  GENESIS_RECORD,
  GENESIS_SIG,
  TEST_KEY,
  TEST_SEED,
} from './support.ts';

const genesis = parseRecord(GENESIS_RECORD);
const block1 = parseRecord(BLOCK_1_RECORD);

describe('mining', () => {
  it.each([genesis, block1])('finds the first nonce that meets the work, from 0', (block) => {
    const { nonce: _, ...fields } = block.header;
    expect(mine(fields as typeof fields)).toEqual(block.header);
  });

  it('refuses a header outside the grammar', () => {
    const { nonce: _, ...fields } = block1.header;
    expect(() => mine({ ...fields, time: -1 })).toThrow('header.time');
  });
});

describe('the signature', () => {
  it('is the worked examples’', () => {
    expect(signHash(GENESIS_H, TEST_SEED)).toBe(GENESIS_SIG);
    expect(signHash(BLOCK_1_H, TEST_SEED)).toBe(block1.sig);
  });

  it('is valid for its own hash and key only', () => {
    expect(verifySignature(GENESIS_SIG, GENESIS_H, TEST_KEY)).toBe(true);
    expect(verifySignature(GENESIS_SIG, BLOCK_1_H, TEST_KEY)).toBe(false);
    const other = bytesToHex(ed25519.Point.BASE.double().toBytes());
    expect(verifySignature(GENESIS_SIG, GENESIS_H, other)).toBe(false);
  });

  it('needs the key and R to be points of the prime-order subgroup', () => {
    // The identity signs anything for itself under the looser rules: R = B·0, S = 0.
    const identity = `01${'0'.repeat(62)}`;
    expect(verifySignature(identity + '0'.repeat(64), GENESIS_H, identity)).toBe(false);
    // The TEST key plus a point of order 2: canonical, not of small order, not torsion-free.
    const order2 = ed25519.Point.fromHex(`ec${'f'.repeat(60)}7f`);
    const mixed = ed25519.Point.fromHex(TEST_KEY).add(order2);
    expect(mixed.isSmallOrder()).toBe(false);
    expect(verifySignature(GENESIS_SIG, GENESIS_H, bytesToHex(mixed.toBytes()))).toBe(false);
    const r = ed25519.Point.fromHex(GENESIS_SIG.slice(0, 64)).add(order2);
    const sig = bytesToHex(r.toBytes()) + GENESIS_SIG.slice(64);
    expect(verifySignature(sig, GENESIS_H, TEST_KEY)).toBe(false);
    expect(verifySignature('f'.repeat(128), GENESIS_H, TEST_KEY)).toBe(false);
  });
});

/** A number below the group's order, from bytes read as little-endian. */
const scalar = (bytes: Uint8Array) =>
  ed25519.Point.Fn.create(BigInt(`0x${bytesToHex(bytes.toReversed())}`));
const little = (n: bigint) => hexToBytes(n.toString(16).padStart(64, '0')).toReversed();

/**
 * What the holder of the TEST key can make outside the rules: a signature over genesis's hash that
 * satisfies the looser, cofactored equation, for a key and an R moved by these points.
 */
function crafted(r: bigint, moveKey: typeof ORDER_2, moveR: typeof ORDER_2) {
  const A = ed25519.Point.fromHex(TEST_KEY).add(moveKey).toBytes();
  const base = r === 0n ? ed25519.Point.ZERO : ed25519.Point.BASE.multiply(r);
  const R = base.add(moveR).toBytes();
  const message = concatBytes(utf8ToBytes('vpw-block-v1\n'), hexToBytes(GENESIS_H));
  const k = scalar(sha512(concatBytes(R, A, message)));
  const a = ed25519.utils.getExtendedPublicKey(TEST_SEED).scalar;
  const S = ed25519.Point.Fn.create(r + k * a);
  const sig = bytesToHex(concatBytes(R, little(S)));
  return { sig, key: bytesToHex(A), R, A, message };
}
const ORDER_2 = ed25519.Point.fromHex(`ec${'f'.repeat(60)}7f`);
const ZERO = ed25519.Point.ZERO;

describe('a signature the looser equation accepts', () => {
  it.each([
    ['an honest one', 5n, ZERO, ZERO, true],
    ['a key with a small-order part', 5n, ORDER_2, ZERO, false],
    ['an R with a small-order part', 5n, ZERO, ORDER_2, false],
    ['an R that is the identity', 0n, ZERO, ZERO, false],
  ])('is judged by the points too: %s', (_, r, moveKey, moveR, valid) => {
    const { sig, key, message } = crafted(r, moveKey, moveR);
    const loose = ed25519.verify(hexToBytes(sig), message, hexToBytes(key), { zip215: false });
    expect(loose).toBe(true);
    expect(verifySignature(sig, GENESIS_H, key)).toBe(valid);
  });
});

describe('the point predicate', () => {
  it.each([
    [TEST_KEY, true],
    // The identity, and the identity written with y + p.
    [`01${'0'.repeat(62)}`, false],
    [`ee${'f'.repeat(60)}7f`, false],
    // y = 3 + p, which looser decoding reads as y = 3.
    [`f0${'f'.repeat(60)}7f`, false],
    // y = 2 is on no point of the curve.
    [`02${'0'.repeat(62)}`, false],
    [`ec${'f'.repeat(60)}7f`, false],
  ])('judges %s', (point, usable) => expect(isUsablePoint(hexToBytes(point))).toBe(usable));
});

describe('a block', () => {
  const sealed = (header: object): Block => {
    const H = parseRecord(jcs({ header, sig: '0'.repeat(128) })).H;
    return parseRecord(jcs({ header, sig: signHash(H, TEST_SEED) }));
  };

  it('is valid under the chain’s key', () => {
    expect(() => checkBlock(genesis, TEST_KEY)).not.toThrow();
    expect(() => checkBlock(block1, TEST_KEY)).not.toThrow();
  });

  it('must meet the proof of work', () => {
    const block = sealed({ ...block1.header, nonce: 0 });
    expect(() => checkBlock(block, TEST_KEY)).toThrow(
      new Error('block 1 does not meet the proof of work'),
    );
  });

  it('must be signed by the key', () => {
    const forged = parseRecord(BLOCK_1_RECORD.replace(/"sig":"7/, '"sig":"8'));
    expect(() => checkBlock(forged, TEST_KEY)).toThrow(
      new Error('block 1 is not signed by this signer’s key'),
    );
  });

  it('must name the key when it is genesis', () => {
    const { nonce: _, ...fields } = genesis.header;
    const other = bytesToHex(ed25519.Point.BASE.toBytes());
    const block = sealed(mine({ ...fields, height: 0, key: other, msg: 'TEST' }));
    expect(() => checkBlock(block, TEST_KEY)).toThrow(
      new Error('block 0 names another key than this signer’s'),
    );
  });
});
