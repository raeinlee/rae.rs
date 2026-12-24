// When a drag turns the torus, and when it is a tap or a scroll (R-ASC-07).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Drag, moveDrag, startDrag } from '../../../src/lib/ascii/drag.ts';

const WIDTH = 200;
const follow = (drag: Drag, points: [number, number][]) => {
  let at = drag;
  let across = 0;
  let down = 0;
  for (const [x, y] of points) {
    const moved = moveDrag(at, x, y, WIDTH);
    at = moved.drag;
    across += moved.turn?.across ?? 0;
    down += moved.turn?.down ?? 0;
  }
  return { phase: at.phase, across, down };
};

describe('on touch', () => {
  const touch = startDrag(100, 100, true);

  it('waits for the finger to pass the threshold', () => {
    expect(follow(touch, [[109, 100]])).toEqual({ phase: 'waiting', across: 0, down: 0 });
  });

  it('turns with a sideways drag, starting where it passed the threshold', () => {
    expect(follow(touch, [[110, 103]])).toEqual({ phase: 'turning', across: 0, down: 0 });
    // Half the width of the drawing is one radian, so the ring follows the finger.
    expect(
      follow(touch, [
        [110, 100],
        [210, 150],
      ]),
    ).toEqual({ phase: 'turning', across: 1, down: 0.5 });
  });

  it('leaves a swipe that starts up or down to the page, whatever it does next', () => {
    const swipe: [number, number][] = [
      [102, 88],
      [180, 80],
    ];
    expect(follow(touch, swipe)).toEqual({ phase: 'scrolling', across: 0, down: 0 });
    expect(follow(touch, [[110, 110]]).phase).toBe('scrolling');
  });

  it('never turns for a movement at least as tall as it is wide', () => {
    const along = fc.integer({ min: -300, max: 300 });
    fc.assert(
      fc.property(along, along, along, along, (dx, dy, x, y) => {
        fc.pre(Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= 10);
        expect(
          follow(touch, [
            [100 + dx, 100 + dy],
            [x, y],
          ]),
        ).toEqual({ phase: 'scrolling', across: 0, down: 0 });
      }),
    );
  });
});

describe('with a mouse', () => {
  const mouse = startDrag(100, 100, false);

  it('turns in any direction, once it moves more than a click does', () => {
    expect(follow(mouse, [[102, 102]]).phase).toBe('waiting');
    expect(
      follow(mouse, [
        [100, 104],
        [100, 154],
      ]),
    ).toEqual({ phase: 'turning', across: 0, down: 0.5 });
    expect(
      follow(mouse, [
        [96, 100],
        [46, 100],
      ]),
    ).toEqual({ phase: 'turning', across: -0.5, down: 0 });
  });
});
