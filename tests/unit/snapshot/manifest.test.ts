import { describe, expect, it } from 'vitest';
import { FormatError, jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { sha256 } from '../../../src/lib/crypto/hash.ts';
import {
  buildManifest,
  isDocumentPath,
  manifestBytes,
  parseManifest,
} from '../../../src/lib/snapshot/manifest.ts';
import {
  inclusionProof,
  leafHash,
  merkleRoot,
  verifyInclusion,
} from '../../../src/lib/snapshot/merkle.ts';

const doc = (path: string) => ({ path, bytes: new TextEncoder().encode(path) });

describe('document paths (§4.4.3)', () => {
  it.each(['site.json', 'posts/a.md', 'work/a-1-b.md', 'log/2026-01-x.json'])(
    'accepts %s',
    (path) => {
      expect(isDocumentPath(path)).toBe(true);
    },
  );

  it.each([
    '',
    '/site.json',
    'site.json/',
    'site.yml',
    'xsite.json',
    'site.json\n',
    'posts/a.json',
    'log/a.md',
    'log/a.yml',
    'posts/A.md',
    'posts/a--b.md',
    'posts/-a.md',
    'posts/a-.md',
    'posts/.md',
    'posts/é.md',
    'posts/a/b.md',
    'posts/../site.json',
    'drafts/posts/a.md',
    'notes/a.md',
    'postsa.md',
    'posts/axmd',
  ])('refuses %j', (path) => {
    expect(isDocumentPath(path)).toBe(false);
  });
});

describe('leaves and proofs', () => {
  it('a leaf needs a 32-byte content hash', () => {
    expect(() => leafHash(new Uint8Array(31), 'site.json')).toThrow(
      new RangeError('a content hash is 32 bytes, not 31'),
    );
  });

  it('refuses a step past the root, even when the result matches the given root', () => {
    const leaf = new Uint8Array(32);
    const step = new Uint8Array(32).fill(7);
    const root = sha256(Uint8Array.of(1, ...step, ...leaf));
    expect(verifyInclusion({ index: 1, size: 2, leaf, proof: [step], root })).toBe(true);
    expect(verifyInclusion({ index: 0, size: 1, leaf, proof: [step], root })).toBe(false);
  });

  it('refuses a step or a leaf that is not 32 bytes, even when the result matches', () => {
    const hash = new Uint8Array(32);
    const short = new Uint8Array(31);
    const root = sha256(Uint8Array.of(1, ...short, ...hash));
    expect(verifyInclusion({ index: 1, size: 2, leaf: hash, proof: [short], root })).toBe(false);
    expect(verifyInclusion({ index: 0, size: 1, leaf: short, proof: [], root: short })).toBe(false);
  });

  it.each([-1, 2, 0.5])('there is no proof for index %s of 2 leaves', (index) => {
    const leaves = [new Uint8Array(32), new Uint8Array(32)];
    expect(() => inclusionProof(leaves, index)).toThrow('no leaf');
  });

  it.each([-1, 0.5, 1, Number.NaN])('no proof checks for index %s of size 1', (index) => {
    const leaf = new Uint8Array(32);
    expect(verifyInclusion({ index, size: 1, leaf, proof: [], root: leaf })).toBe(false);
    expect(verifyInclusion({ index: 0, size: 1, leaf, proof: [], root: leaf })).toBe(true);
  });

  it('checks a proof whose index does not fit in 32 bits', () => {
    // The last leaf of a tree of 2^40 + 1 leaves has one sibling, the root of the first 2^40, so
    // its proof has the same shape as the second leaf's in a tree of 2.
    const leaf = leafHash(new Uint8Array(32), 'site.json');
    const sibling = leafHash(new Uint8Array(32), 'posts/a.md');
    const claim = { leaf, proof: [sibling], root: merkleRoot([sibling, leaf]) };
    expect(verifyInclusion({ ...claim, index: 2 ** 40, size: 2 ** 40 + 1 })).toBe(true);
    expect(verifyInclusion({ ...claim, index: 2 ** 40 - 1, size: 2 ** 40 + 1 })).toBe(false);
  });
});

describe('building a manifest', () => {
  it('sorts by path bytes and numbers the documents from 0', () => {
    const paths = [
      'work/a.md',
      'posts/b.md',
      'site.json',
      'posts/a.md',
      'posts/a-b.md',
      'log/z.json',
    ];
    const { documents } = buildManifest(3, paths.map(doc));
    expect(documents.map(({ path }) => path)).toEqual([
      'log/z.json',
      'posts/a-b.md',
      'posts/a.md',
      'posts/b.md',
      'site.json',
      'work/a.md',
    ]);
    expect(documents.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('refuses a path outside the grammar and a path given twice', () => {
    expect(() => buildManifest(1, [doc('drafts/posts/a.md')])).toThrow(
      'drafts/posts/a.md is not a document path',
    );
    expect(() => buildManifest(1, [doc('site.json'), doc('site.json')])).toThrow(
      'site.json is given twice',
    );
  });

  it('leaves the given list as it was', () => {
    const given = [doc('site.json'), doc('log/a.json')];
    buildManifest(1, given);
    expect(given.map(({ path }) => path)).toEqual(['site.json', 'log/a.json']);
  });
});

describe('parsing a manifest', () => {
  const manifest = buildManifest(1, [doc('site.json'), doc('posts/a.md')]);
  const [first, second] = manifest.documents;

  it('reads back what was built', () => {
    expect(parseManifest(manifestBytes(manifest))).toEqual(manifest);
  });

  it.each([
    ['a list', [], 'manifest must be an object'],
    ['another version', { ...manifest, v: 2 }, 'manifest.v'],
    ['a boolean height', { ...manifest, height: true }, 'manifest.height'],
    ['an uppercase root', { ...manifest, root: 'AB'.repeat(32) }, 'manifest.root'],
    ['an unknown field', { ...manifest, note: '' }, 'exactly the fields'],
    ['documents that are not a list', { ...manifest, documents: {} }, 'manifest.documents'],
    ['a missing field', { ...manifest, documents: [{ path: 'site.json' }] }, 'exactly the fields'],
    ['a path that is not text', { ...manifest, documents: [{ ...first, path: 1 }] }, '.path'],
    ['a short hash', { ...manifest, documents: [{ ...first, hash: 'ab' }] }, '.hash'],
    ['a negative index', { ...manifest, documents: [{ ...first, index: '0' }] }, '.index'],
    [
      'a proof that is not a list',
      { ...manifest, documents: [{ ...first, proof: 'ab' }] },
      '.proof',
    ],
    [
      'a proof step that is not a hash',
      { ...manifest, documents: [first, { ...second, proof: ['ab'] }] },
      'documents[1].proof[0]',
    ],
  ])('refuses %s', (_, value, reason) => {
    expect(() => parseManifest(jcsBytes(value))).toThrow(FormatError);
    expect(() => parseManifest(jcsBytes(value))).toThrow(reason);
  });
});
