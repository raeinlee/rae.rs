import fc from 'fast-check';
import { describe, it } from 'vitest';
import { sha256 } from '../../../src/lib/crypto/hash.ts';
import { inclusionProof, merkleRoot, verifyInclusion } from '../../../src/lib/snapshot/merkle.ts';

const leaves = Array.from({ length: 64 }, (_, i) => sha256(Uint8Array.of(i)));
/** Every tree of 1 to 64 leaves, with its root and all its proofs. */
const TREES = leaves.map((_, i) => {
  const own = leaves.slice(0, i + 1);
  return { own, root: merkleRoot(own), proofs: own.map((_leaf, m) => inclusionProof(own, m)) };
});

/** A tree size n, up to 64, and an index below it. */
const place = fc
  .integer({ min: 1, max: 64 })
  .chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: 0, max: n - 1 })));

function claim(n: number, index: number) {
  const tree = TREES[n - 1] as (typeof TREES)[number];
  return {
    index,
    size: n,
    leaf: tree.own[index] as Uint8Array,
    proof: tree.proofs[index] as Uint8Array[],
    root: tree.root,
  };
}
const flip = (bytes: Uint8Array, bit: number) =>
  bytes.map((byte, i) => (i === bit >> 3 ? byte ^ (1 << (bit & 7)) : byte));

describe('inclusion proofs (properties)', () => {
  it('every proof checks, for every index of every size up to 64', () => {
    const all = TREES.flatMap((tree, i) => tree.own.map((_, m) => claim(i + 1, m)));
    fc.assert(
      fc.property(fc.nat({ max: all.length - 1 }), (i) => verifyInclusion(all[i] as never)),
    );
    // And exhaustively: the 2080 places are few enough to check each one.
    if (!all.every(verifyInclusion)) throw new Error('a proof does not check');
  });

  it('a proof fails for any other index or leaf', () => {
    fc.assert(
      fc.property(place, fc.nat({ max: 63 }), ([n, m], other) => {
        fc.pre(other !== m);
        const good = claim(n, m);
        const leaf = leaves[other] as Uint8Array;
        return !verifyInclusion({ ...good, index: other }) && !verifyInclusion({ ...good, leaf });
      }),
    );
  });

  it('a proof fails with one bit flipped, a step missing or a step added', () => {
    fc.assert(
      fc.property(place, fc.nat({ max: 255 }), fc.nat(), ([n, m], bit, pick) => {
        const good = claim(n, m);
        const at = pick % Math.max(good.proof.length, 1);
        const flipped = good.proof.map((p, i) => (i === at ? flip(p, bit) : p));
        const bad = [
          { ...good, root: flip(good.root, bit) },
          { ...good, proof: [...good.proof, good.root] },
          { ...good, proof: [good.root, ...good.proof] },
          ...(n > 1
            ? [
                { ...good, proof: flipped },
                { ...good, proof: good.proof.slice(1) },
              ]
            : []),
        ];
        return !bad.some(verifyInclusion);
      }),
    );
  });
});
