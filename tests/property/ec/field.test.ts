import fc from 'fast-check';
import { expect, it } from 'vitest';
import { add, type Point, walk } from '../../../src/lib/ec/field.ts';

const points: Point[] = [null];
for (let x = 0; x < 53; x++) {
  for (let y = 0; y < 53; y++) {
    if ((y * y - x ** 3 - 7) % 53 === 0) points.push({ x, y });
  }
}
const point = fc.constantFrom(...points);

it('finds 54 points by brute force and visits each exactly once before returning to infinity', () => {
  // Translating the complete orbit by any point permutes the same set.
  fc.assert(
    fc.property(point, (p) => {
      expect(new Set(walk.map((q) => JSON.stringify(add(p, q))))).toEqual(
        new Set(points.map((q) => JSON.stringify(q))),
      );
    }),
  );
  expect(points).toHaveLength(54);
  expect(walk[0]).toEqual({ x: 2, y: 11 });
  expect(walk.at(-1)).toBeNull();
  const order = walk.indexOf(null) + 1;
  expect(order).toBe(54);
  expect(points.length % order).toBe(0);
  expect(new Set(walk.map((p) => JSON.stringify(p)))).toEqual(
    new Set(points.map((p) => JSON.stringify(p))),
  );
  for (const [i, p] of walk.entries()) expect(add(p, { x: 2, y: 11 })).toEqual(walk[(i + 1) % 54]);
});

it('has identity and inverses', () => {
  fc.assert(
    fc.property(point, (p) => {
      expect(add(null, p)).toEqual(p);
      expect(add(p, null)).toEqual(p);
      expect(add(p, p && { x: p.x, y: (53 - p.y) % 53 })).toBeNull();
    }),
  );
});

it('is closed, commutative and associative', () => {
  fc.assert(
    fc.property(point, point, point, (p, q, r) => {
      const sum = add(p, q);
      expect(points).toContainEqual(sum);
      expect(sum).toEqual(add(q, p));
      expect(add(sum, r)).toEqual(add(p, add(q, r)));
    }),
  );
});
