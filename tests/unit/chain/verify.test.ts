import { describe, expect, it } from 'vitest';
import type { Header } from '../../../src/lib/chain/header.ts';
import { jcs, jcsBytes } from '../../../src/lib/chain/jcs.ts';
import {
  type Chain,
  isEquivocation,
  verifyChain,
  verifyCheckpoint,
  verifyDocument,
  verifyRecord,
  verifyWebsite,
} from '../../../src/lib/chain/verify.ts';
import { hexToBytes } from '../../../src/lib/crypto/hex.ts';
import { manifestBytes } from '../../../src/lib/snapshot/manifest.ts';
import {
  DOCUMENTS,
  FOREIGN_GENESIS,
  GENESIS,
  hashOf,
  MANIFEST,
  ONE,
  OTHER_GENESIS,
  OTHER_ONE,
  seal,
  TEST_KEY,
  TWO,
  TWO_EARLIER,
  TWO_ELSEWHERE,
} from './test-chain.ts';

const KEY = hexToBytes(TEST_KEY);
const PIN = { genesis: hashOf(GENESIS), key: TEST_KEY };
const RECORDS = [GENESIS, ONE, TWO].map(seal);
const failed = (step: string, height?: number) =>
  expect.objectContaining({ valid: false, step, ...(height === undefined ? {} : { height }) });
const utf8 = (text: string) => new TextEncoder().encode(text);

/** The record with its header changed and the old signature kept. */
function tampered(record: Uint8Array, change: object): Uint8Array {
  const { header, sig } = JSON.parse(new TextDecoder().decode(record));
  return jcsBytes({ header: { ...header, ...change }, sig });
}
function chainOf(...headers: Header[]): Chain {
  const result = verifyChain(headers.map(seal));
  if (!result.valid) throw new Error(result.reason);
  return result.value;
}

describe('verifying a record', () => {
  it('accepts a valid record and returns its header and hash', () => {
    expect(verifyRecord(seal(ONE), 1, KEY)).toEqual({
      valid: true,
      value: { header: ONE, hash: hashOf(ONE) },
    });
  });

  it.each([
    ['bytes that are not a record', utf8('{}'), 'format'],
    ['a trailing line feed', Uint8Array.of(...seal(ONE), 0x0a), 'format'],
    ['JSON nested too deep to read', utf8('['.repeat(1e5) + ']'.repeat(1e5)), 'format'],
    ['a record for another height', seal(TWO), 'height'],
    ['a header without the work', tampered(seal(ONE), { nonce: ONE.nonce + 1 }), 'work'],
    ['a re-mined header with the old signature', tampered(seal(ONE), OTHER_ONE), 'signature'],
  ])('refuses %s, naming the step', (_, record, step) => {
    expect(verifyRecord(record, 1, KEY)).toEqual(failed(step, 1));
  });

  it('refuses another key', () => {
    expect(verifyRecord(seal(ONE), 1, hexToBytes(FOREIGN_GENESIS.key))).toEqual(
      failed('signature'),
    );
  });

  it('says why', () => {
    expect(verifyRecord(utf8('{}'), 1, KEY)).toEqual({
      valid: false,
      step: 'format',
      height: 1,
      reason: 'record must have exactly the fields header, sig',
    });
    expect(verifyRecord(seal(TWO), 1, KEY)).toMatchObject({ reason: 'the record says height 2' });
    for (const [record, reason] of [
      [tampered(seal(ONE), { nonce: 0 }), 'the hash does not start with 16 zero bits'],
      [tampered(seal(ONE), OTHER_ONE), "the signature is not the key's over this block"],
    ] as const) {
      expect(verifyRecord(record, 1, KEY)).toMatchObject({ reason });
    }
  });

  it('refuses every flipped bit', () => {
    const record = seal(ONE);
    // One bit in each byte, a different one from byte to byte.
    for (let i = 0; i < record.length; i++) {
      const flipped = record.map((byte, at) => (at === i ? byte ^ (1 << (i & 7)) : byte));
      expect(verifyRecord(flipped, 1, KEY).valid, `byte ${i}`).toBe(false);
    }
  });
});

describe('verifying a chain', () => {
  it('accepts the chain, with and without the pin, and returns its blocks', () => {
    const value = {
      genesis: hashOf(GENESIS),
      key: TEST_KEY,
      blocks: [GENESIS, ONE, TWO].map((header) => ({ header, hash: hashOf(header) })),
    };
    expect(verifyChain(RECORDS)).toEqual({ valid: true, value });
    expect(verifyChain(RECORDS, PIN)).toEqual({ valid: true, value });
  });

  it('accepts genesis alone', () => {
    expect(verifyChain([seal(GENESIS)], PIN).valid).toBe(true);
  });

  it.each([
    ['no records', [], 'genesis', 0],
    ['a chain without its genesis', [seal(ONE), seal(TWO)], 'genesis', 0],
    ['a genesis that does not parse', [utf8('x')], 'format', 0],
    [
      'a genesis key of small order',
      [tampered(seal(GENESIS), { key: `01${'00'.repeat(31)}` })],
      'key',
      0,
    ],
    ['a genesis signed by a key it does not name', [seal(FOREIGN_GENESIS)], 'signature', 0],
    ['a genesis without the work', [tampered(seal(GENESIS), { nonce: 0 })], 'work', 0],
    ['a missing block', [seal(GENESIS), seal(TWO)], 'height', 1],
    ['blocks in another order', [seal(GENESIS), seal(TWO), seal(ONE)], 'height', 1],
    ['a block on another block', [seal(GENESIS), seal(ONE), seal(TWO_ELSEWHERE)], 'prev', 2],
    ['a block on another genesis', [seal(OTHER_GENESIS), seal(ONE)], 'prev', 1],
    ['time going backwards', [seal(GENESIS), seal(ONE), seal(TWO_EARLIER)], 'time', 2],
    ['a damaged tip', [seal(GENESIS), seal(ONE), utf8('{}')], 'format', 2],
  ])('refuses %s, naming the step and the height', (_, records, step, height) => {
    expect(verifyChain(records)).toEqual(failed(step, height));
  });

  it('refuses a replaced genesis and another key, against the pin', () => {
    expect(verifyChain([seal(OTHER_GENESIS)]).valid).toBe(true);
    expect(verifyChain([seal(OTHER_GENESIS)], PIN)).toEqual(failed('pin', 0));
    expect(verifyChain(RECORDS, { ...PIN, key: FOREIGN_GENESIS.key })).toEqual(failed('pin', 0));
  });

  it('says why', () => {
    const reason = (records: Uint8Array[], pin?: typeof PIN) => {
      const result = verifyChain(records, pin);
      return result.valid ? '' : result.reason;
    };
    expect(reason([])).toBe('the chain has no genesis block');
    expect(reason([seal(ONE)])).toBe('the first record is not a genesis block');
    expect(reason([tampered(seal(GENESIS), { key: '00'.repeat(32) })])).toBe(
      "genesis's key is not a usable public key",
    );
    expect(reason([seal(OTHER_GENESIS)], PIN)).toBe('genesis or its key is not the pinned one');
    expect(reason([seal(GENESIS), seal(ONE), seal(TWO_ELSEWHERE)])).toBe(
      'prev is not the hash of block 1',
    );
    expect(reason([seal(GENESIS), seal(ONE), seal(TWO_EARLIER)])).toBe(
      'time is earlier than in block 1',
    );
  });
});

describe('two records at one height', () => {
  it('reports two different valid records', () => {
    expect(isEquivocation(seal(ONE), seal(OTHER_ONE), 1, KEY)).toBe(true);
  });

  it('is not equivocation when they are the same, or either is not valid at that height', () => {
    expect(isEquivocation(seal(ONE), seal(ONE), 1, KEY)).toBe(false);
    expect(isEquivocation(seal(ONE), seal(TWO), 1, KEY)).toBe(false);
    expect(isEquivocation(seal(TWO), seal(ONE), 1, KEY)).toBe(false);
  });
});

describe('verifying the website', () => {
  const chain = chainOf(GENESIS, ONE, TWO);
  const served = new Map(DOCUMENTS.map(({ path, bytes }) => [path, bytes]));
  const [first, second, third] = MANIFEST.documents;
  const listing = (...documents: unknown[]) => jcsBytes({ ...MANIFEST, documents });

  it('accepts the state of the tip', () => {
    expect(verifyWebsite(chain, manifestBytes(MANIFEST), served)).toEqual({
      valid: true,
      value: MANIFEST,
    });
  });

  it('says that genesis alone commits no content', () => {
    expect(verifyWebsite(chainOf(GENESIS), manifestBytes(MANIFEST), served)).toEqual({
      valid: false,
      step: 'no-content',
      reason: 'the chain holds only its genesis, which commits no content',
    });
  });

  it.each([
    ['a manifest that does not parse', utf8('{}'), 'format', 'manifest must have'],
    ['a manifest nested too deep', utf8('['.repeat(1e5) + ']'.repeat(1e5)), 'format', ''],
    ['an older height', jcsBytes({ ...MANIFEST, height: 1 }), 'tip', "not the tip's"],
    ['another root', jcsBytes({ ...MANIFEST, root: '00'.repeat(32) }), 'tip', "not the tip's"],
    [
      'a path outside the grammar',
      listing({ ...first, path: 'drafts/posts/a.md' }, second, third),
      'paths',
      'drafts/posts/a.md is not a document path',
    ],
    [
      'documents out of order',
      listing({ ...second, index: 0 }, { ...first, index: 1 }, third),
      'paths',
      'log/a.json is out of order',
    ],
    [
      'a path listed twice',
      listing(first, { ...first, index: 1 }, third),
      'paths',
      'log/a.json is out of order',
    ],
    [
      'a wrong index',
      listing(first, { ...second, index: 2 }, third),
      'paths',
      'posts/b.md is out of order',
    ],
    ['a document left out', listing(first, second), 'root', "do not give the tip's root"],
    [
      'another content hash',
      listing(first, { ...second, hash: '00'.repeat(32) }, third),
      'root',
      "do not give the tip's root",
    ],
    [
      'a wrong proof',
      listing(first, { ...second, proof: first?.proof }, third),
      'proof',
      'the proof of posts/b.md does not check',
    ],
  ])('refuses %s', (_, manifest, step, reason) => {
    const result = verifyWebsite(chain, manifest, served);
    expect(result).toEqual(failed(step));
    expect(result).toMatchObject({ reason: expect.stringContaining(reason) });
  });

  it('gives a height only for a record that failed', () => {
    expect(verifyWebsite(chain, utf8('{}'), served)).not.toHaveProperty('height');
    expect(verifyRecord(utf8('{}'), 1, KEY)).toHaveProperty('height', 1);
  });

  it("throws on a caller's mistake, which is not a failed step", () => {
    const empty: Chain = { ...chain, blocks: [] };
    expect(() => verifyWebsite(empty, manifestBytes(MANIFEST), served)).toThrow(TypeError);
  });

  it('refuses a served document that is missing or changed by one byte', () => {
    const changed = new Map(served).set('posts/b.md', utf8('TEST c'));
    expect(verifyWebsite(chain, manifestBytes(MANIFEST), changed)).toEqual({
      valid: false,
      step: 'document',
      reason: 'posts/b.md is not the document the chain commits to',
    });
    const missing = new Map(served);
    missing.delete('site.json');
    expect(verifyWebsite(chain, manifestBytes(MANIFEST), missing)).toMatchObject({
      step: 'document',
      reason: 'site.json was not served',
    });
  });
});

describe('verifying one document', () => {
  const chain = chainOf(GENESIS, ONE, TWO);
  const [document] = DOCUMENTS.slice(1);
  const claim = {
    bytes: document?.bytes as Uint8Array,
    path: 'posts/b.md',
    index: 1,
    size: 3,
    proof: MANIFEST.documents[1]?.proof as string[],
    height: 2,
  };
  const checkpoint = { height: 1, hash: hashOf(ONE) };

  it('accepts a document, with and without a checkpoint, and returns its block', () => {
    const value = chain.blocks[2];
    expect(verifyDocument(chain, claim)).toEqual({ valid: true, value });
    expect(verifyDocument(chain, claim, checkpoint)).toEqual({ valid: true, value });
    expect(verifyDocument(chain, claim, { height: 2, hash: hashOf(TWO) }).valid).toBe(true);
  });

  it.each([
    ['other bytes', { bytes: utf8('TEST c') }, 'proof', 'the proof does not check'],
    ['another path', { path: 'work/b.md' }, 'proof', 'the proof does not check'],
    ['another index', { index: 0 }, 'proof', 'the proof does not check'],
    ['another size', { size: 2 }, 'proof', 'the proof does not check'],
    ['another proof', { proof: [] }, 'proof', 'the proof does not check'],
    ['a proof that is not hex', { proof: ['zz'] }, 'format', 'proof[0] must be 64'],
    ['an earlier block', { height: 1 }, 'proof', 'the proof does not check'],
    ['genesis', { height: 0 }, 'no-content', 'genesis commits no content'],
    ['a height past the tip', { height: 3 }, 'height', 'the chain has no block 3'],
  ])('refuses %s', (_, change, step, reason) => {
    const result = verifyDocument(chain, { ...claim, ...change });
    expect(result).toEqual(failed(step));
    expect(result).toMatchObject({ reason: expect.stringContaining(reason) });
  });

  it('refuses a chain that does not extend the checkpoint, truncation included', () => {
    const kept = { height: 2, hash: hashOf(TWO) };
    const fork = chainOf(GENESIS, OTHER_ONE, TWO_ELSEWHERE);
    expect(verifyDocument(fork, claim, kept)).toEqual({
      valid: false,
      step: 'checkpoint',
      reason: 'block 2 is not the one the checkpoint kept',
    });
    const cut: Chain = { ...chain, blocks: chain.blocks.slice(0, 3) };
    expect(verifyDocument(cut, claim, { height: 3, hash: kept.hash })).toEqual(
      failed('checkpoint'),
    );
  });
});

describe('verifying a checkpoint', () => {
  const chain = chainOf(GENESIS, ONE, TWO);

  it('accepts a block the chain holds, genesis and the tip included, and returns it', () => {
    for (const [height, header] of [GENESIS, ONE, TWO].entries()) {
      expect(verifyCheckpoint(chain, { height, hash: hashOf(header) })).toEqual({
        valid: true,
        value: chain.blocks[height],
      });
    }
  });

  it('refuses another block at that height, and a height past the tip', () => {
    expect(verifyCheckpoint(chain, { height: 1, hash: hashOf(OTHER_ONE) })).toEqual({
      valid: false,
      step: 'checkpoint',
      reason: 'block 1 is not the one the checkpoint kept',
    });
    expect(verifyCheckpoint(chain, { height: 3, hash: hashOf(TWO) })).toEqual(failed('checkpoint'));
  });
});

it('the TEST chain is in canonical form', () => {
  expect(new TextDecoder().decode(seal(GENESIS))).toContain(jcs(GENESIS));
});
