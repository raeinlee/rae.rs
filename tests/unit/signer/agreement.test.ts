// The signer and this repository implement the same protocol (whitepaper §4.4, R-CRY-13): from the
// same state they make the same root, header, hash and record, byte for byte.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Header, hashOf, parseRecord } from '../../../signer/src/block.ts';
import { jcs } from '../../../signer/src/jcs.ts';
import { mine } from '../../../signer/src/mine.ts';
import { checkBlock, publicKeyOf, signHash } from '../../../signer/src/signature.ts';
import { isDocumentPath, rootOf } from '../../../signer/src/tree.ts';
import * as chain from '../../../src/lib/chain/jcs.ts';
import { blockHash, genesisFields, mine as siteMine } from '../../../src/lib/chain/mine.ts';
import { recordBytes } from '../../../src/lib/chain/record.ts';
import { signBlockHash } from '../../../src/lib/chain/signature.ts';
import { verifyChain } from '../../../src/lib/chain/verify.ts';
import { sha256 } from '../../../src/lib/crypto/hash.ts';
import { bytesToHex } from '../../../src/lib/crypto/hex.ts';
import { buildManifest, isDocumentPath as isSitePath } from '../../../src/lib/snapshot/manifest.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
/** The public TEST seed (§4.4.11). */
const seed = sha256(utf8('vpw-test-seed-v1'));
const key = publicKeyOf(seed);

const hex = (length: number) =>
  fc.string({ unit: fc.constantFrom(...'0123456789abcdef'), minLength: length, maxLength: length });
const id = fc
  .array(fc.string({ unit: fc.constantFrom(...'az09'), minLength: 1, maxLength: 4 }), {
    minLength: 1,
    maxLength: 3,
  })
  .map((parts) => parts.join('-'));
const path = fc.oneof(
  fc.constant('site.json'),
  id.map((name) => `posts/${name}.md`),
  id.map((name) => `work/${name}.md`),
  id.map((name) => `log/${name}.json`),
);

/**
 * Seconds after 1,800,000,000, one for each block. At these times the first nonces are 1392, 587,
 * 1071 and 768, so that mining each block twice stays quick under coverage.
 */
const TIMES = [41, 108, 115, 147] as const;

describe('the signer and the site agree', () => {
  it('on canonical JSON', () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => jcs(value) === chain.jcs(value)));
  });

  it('on the root of any state', () => {
    const state = fc.uniqueArray(fc.record({ path, bytes: fc.uint8Array({ maxLength: 20 }) }), {
      selector: (document) => document.path,
      minLength: 1,
      maxLength: 12,
    });
    fc.assert(
      fc.property(state, (documents) => {
        const own = new Map(documents.map((document) => [document.path, document.bytes]));
        expect(rootOf(own)).toBe(buildManifest(1, documents).root);
      }),
    );
  });

  it('on which paths a document may have', () => {
    const near = fc.oneof(
      path,
      fc.string(),
      path.map((name) => `drafts/${name}`),
    );
    fc.assert(fc.property(near, (name) => isDocumentPath(name) === isSitePath(name)));
  });

  it('on the hash of any header', () => {
    const number = fc.maxSafeNat();
    const header = fc.record({
      v: fc.constant(1 as const),
      height: number.map((n) => n || 1),
      prev: hex(64),
      time: number,
      root: hex(64),
      code: hex(40),
      nonce: number,
    });
    fc.assert(fc.property(header, (fields) => hashOf(fields) === bytesToHex(blockHash(fields))));
  });

  it('on a chain’s records, which the site’s verifier accepts', () => {
    const genesis = { time: 1_800_000_000 + TIMES[0], msg: 'TEST agreement "nonce":0 é\n漢', key };
    const own: string[] = [];
    const site: Uint8Array[] = [];
    let prev = '';
    for (const [height, seconds] of TIMES.entries()) {
      const fields =
        height === 0
          ? genesisFields(genesis)
          : {
              v: 1 as const,
              height,
              prev,
              time: 1_800_000_000 + seconds,
              root: `${height}`.repeat(64),
              code: 'c'.repeat(40),
            };
      const header = mine(fields);
      prev = hashOf(header);
      const record = jcs({ header, sig: signHash(prev, seed) });
      expect(() => checkBlock(parseRecord(record), key)).not.toThrow();
      own.push(record);
      const mined: Header = siteMine(fields);
      site.push(recordBytes(mined, signBlockHash(blockHash(mined), seed)));
    }
    expect(own.map((record) => parseRecord(record).header.nonce)).toEqual([1392, 587, 1071, 768]);
    expect(own.map(utf8)).toEqual(site);
    expect(verifyChain(own.map(utf8))).toMatchObject({ valid: true });
  });
});
