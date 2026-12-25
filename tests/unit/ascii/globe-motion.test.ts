// Turning the globe (R-ASC-07). Its rotation is the latitude and longitude at its center.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Rotation } from '../../../src/lib/ascii/frame.ts';
import { FIRST_VIEW, spinGlobe, turnGlobe } from '../../../src/lib/ascii/globe-motion.ts';

/** Where the ground at the center of one view is seen in another: right and down, in radii. */
function seen(ground: Rotation, view: Rotation): [number, number] {
  const east = ground.yaw - view.yaw;
  return [
    Math.cos(ground.pitch) * Math.sin(east),
    Math.cos(ground.pitch) * Math.sin(view.pitch) * Math.cos(east) -
      Math.sin(ground.pitch) * Math.cos(view.pitch),
  ];
}

describe('turning by hand', () => {
  it('keeps the ground under the finger at every latitude a drag can reach', () => {
    const angle = fc.double({ min: -1.2, max: 1.2, noNaN: true });
    const small = fc.double({ min: -0.01, max: 0.01, noNaN: true });
    fc.assert(
      fc.property(angle, angle, small, small, (pitch, yaw, across, down) => {
        const before = { pitch, yaw };
        const [right, below] = seen(before, turnGlobe(before, { across, down }));
        // A drag is measured in halves of the box's width, which is 1.2 times the globe's.
        expect(right).toBeCloseTo(1.2 * across, 2.5);
        expect(below).toBeCloseTo(1.2 * down, 2.5);
      }),
    );
  });

  it('stops short of the poles, so north stays up, and turns back at once', () => {
    const start = { pitch: 0, yaw: 0 };
    const north = turnGlobe(start, { across: 0, down: 9 });
    const south = turnGlobe(start, { across: 0, down: -9 });
    expect(north.pitch).toBeGreaterThan(1.2);
    expect(north.pitch).toBeLessThan(Math.PI / 2);
    expect(south.pitch).toBe(-north.pitch);
    expect(turnGlobe(north, { across: 0, down: -0.1 }).pitch).toBeLessThan(north.pitch);
  });
});

it('turns eastward by itself like the Earth, once in about 25 seconds, at any latitude', () => {
  for (const pitch of [FIRST_VIEW.pitch, 1.2]) {
    const turned = spinGlobe({ pitch, yaw: 0 }, 8000 * Math.PI);
    expect(turned.pitch).toBe(pitch);
    expect(turned.yaw).toBeCloseTo(-2 * Math.PI, 6);
  }
});
