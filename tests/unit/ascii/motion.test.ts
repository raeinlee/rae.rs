// The torus's timing and turning (R-ASC-04, R-ASC-07), without a browser.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Rotation } from '../../../src/lib/ascii/frame.ts';
import {
  FIRST_ROTATION,
  FRAME_MS,
  frameStep,
  keyTurn,
  spin,
  turn,
} from '../../../src/lib/ascii/motion.ts';

/** Where the ring's axis points: right, down and toward the reader. It fixes how the ring looks. */
const axis = ({ pitch, yaw }: Rotation) => [
  Math.cos(pitch) * Math.sin(yaw),
  -Math.sin(pitch),
  Math.cos(pitch) * Math.cos(yaw),
];
const expectSameView = (a: Rotation, b: Rotation) =>
  axis(a).forEach((value, i) => {
    expect(value).toBeCloseTo(axis(b)[i] as number, 6);
  });

describe('frame timing', () => {
  it('never draws two frames less than 50 ms apart, which is 20 a second', () => {
    expect(FRAME_MS).toBe(50);
    expect(frameStep(1000, 1049.9)).toBeUndefined();
    expect(frameStep(1000, 1050)).toBe(50);
  });

  it('starts without a jump, and does not catch up after a long gap', () => {
    expect(frameStep(undefined, 5000)).toBe(0);
    expect(frameStep(1000, 61_000)).toBe(100);
  });

  it('holds for any refresh rate', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 1, max: 40, noNaN: true }), { maxLength: 80 }),
        (gaps) => {
          let now = 0;
          let last: number | undefined;
          const drawn: number[] = [];
          for (const gap of gaps) {
            now += gap;
            if (frameStep(last, now) === undefined) continue;
            last = now;
            drawn.push(now);
          }
          return drawn.every((at, i) => i === 0 || at - (drawn[i - 1] as number) >= FRAME_MS);
        },
      ),
    );
  });
});

describe('turning', () => {
  it('spins slowly about the upright axis: a full turn takes about 25 seconds', () => {
    let rotation = FIRST_ROTATION;
    for (let ms = 0; ms < 8000 * Math.PI; ms += 100 * Math.PI) {
      rotation = spin(rotation, 100 * Math.PI);
      expect(rotation.pitch).toBeCloseTo(FIRST_ROTATION.pitch, 6);
    }
    expectSameView(rotation, FIRST_ROTATION);
    expect(spin({ pitch: 0, yaw: 0 }, 1000).yaw).toBeCloseTo(0.25, 6);
  });

  it('moves the side facing the reader right and down', () => {
    const facing = { pitch: 0, yaw: 0 };
    expect(axis(turn(facing, { across: 0.2, down: 0 }))[0]).toBeCloseTo(Math.sin(0.2), 6);
    expect(axis(turn(facing, { across: 0, down: 0.2 }))[1]).toBeCloseTo(Math.sin(0.2), 6);
  });

  it('turns the same way on screen from every angle, and turning back undoes it', () => {
    const angle = fc.double({ min: -1.4, max: 1.4, noNaN: true });
    const yaw = fc.double({ min: -3.1, max: 3.1, noNaN: true });
    fc.assert(
      fc.property(angle, yaw, angle, (pitch, from, down) => {
        const start = { pitch, yaw: from };
        const [x, y, z] = axis(start) as [number, number, number];
        const turned = turn(start, { across: 0, down });
        const [x2, y2, z2] = axis(turned) as [number, number, number];
        expect(x2).toBeCloseTo(x, 6);
        expect(y2).toBeCloseTo(y * Math.cos(down) + z * Math.sin(down), 6);
        expect(z2).toBeCloseTo(z * Math.cos(down) - y * Math.sin(down), 6);
        expectSameView(turn(turned, { across: 0, down: -down }), start);
      }),
    );
  });

  it('survives rounding when the ring lies exactly flat', () => {
    let rotation: Rotation = { pitch: 0, yaw: 0 };
    for (let i = 0; i < 40; i += 1) rotation = turn(rotation, { across: 0, down: Math.PI / 20 });
    expect(Number.isFinite(rotation.pitch) && Number.isFinite(rotation.yaw)).toBe(true);
  });
});

describe('arrow keys', () => {
  it('each turn the ring its own way, by the same step', () => {
    const step = keyTurn('ArrowRight')?.across as number;
    expect(step).toBeGreaterThan(0);
    expect(keyTurn('ArrowRight')).toEqual({ across: step, down: 0 });
    expect(keyTurn('ArrowLeft')).toEqual({ across: -step, down: 0 });
    expect(keyTurn('ArrowDown')).toEqual({ across: 0, down: step });
    expect(keyTurn('ArrowUp')).toEqual({ across: 0, down: -step });
  });

  it.each(['Tab', 'a', ' ', 'toString'])('leaves %j alone', (key) => {
    expect(keyTurn(key)).toBeUndefined();
  });
});
