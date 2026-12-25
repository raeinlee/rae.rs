// The 404 page's walk through the curve's points (R-CRY-16, R-ASC-06, R-ASC-07).

import { expect, it } from 'vitest';
import { FIRST_STEP, isLast, nextStep, walkOn } from '../../../src/lib/ascii/walk.ts';
import { walk } from '../../../src/lib/ec/field.ts';

it('steps through all 54 points and then starts again at G', () => {
  const visited: number[] = [];
  for (let k = FIRST_STEP.k; visited.length < 54; k = nextStep(k)) visited.push(k);
  expect(visited).toEqual(walk.map((_, i) => i + 1));
  expect(nextStep(54)).toBe(1);
});

it('ends at the point at infinity and nowhere else', () => {
  expect(walk.map((_, i) => i + 1).filter(isLast)).toEqual([54]);
  expect(walk[53]).toBeNull();
});

/** How long each of the first 25 points stays, when time passes in pieces of this many ms. */
function stays(ms: number): number[] {
  const lengths: number[] = [];
  let at = FIRST_STEP;
  for (let since = ms; lengths.length < 25; since += ms) {
    const next = walkOn(at, ms);
    if (next.k !== at.k) {
      expect(next.k).toBe(at.k + 1);
      lengths.push(since);
      since = 0;
    }
    at = next;
  }
  return lengths;
}

it.each([50, 66, 100])('walks by itself at a steady pace, drawn every %i ms', (ms) => {
  // Never more than 3 changes a second, and never so slow that it seems to have stopped.
  expect(Math.min(...stays(ms))).toBeGreaterThan(1000 / 3);
  expect(Math.max(...stays(ms))).toBeLessThanOrEqual(1000);
});
