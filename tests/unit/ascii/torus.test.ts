import { expect, it } from 'vitest';
import { renderFrame } from '../../../src/lib/ascii/engine.ts';
import { torus } from '../../../src/lib/ascii/torus.ts';

const grid = { columns: 64, rows: 32, cellAspect: 0.6 };

it('draws the lit and shaded sides deterministically without using the accent', () => {
  const state = { pitch: 0.68, yaw: -0.44 };
  const frame = renderFrame(torus, state, grid);
  expect(frame).toEqual(renderFrame(torus, state, grid));
  expect(frame).toHaveLength(32);
  for (const row of frame) expect(row).toHaveLength(64);
  expect(new Set(frame.flat().map((c) => c.ch))).toEqual(new Set(' .,-~:;=!*#$@'));
  expect(new Set(frame.flat().map((c) => c.tone))).toEqual(new Set(['fg', 'muted']));
});

it.each([0.4, 0.6, 1])('keeps the face-on ring round at cell aspect %s', (cellAspect) => {
  const frame = renderFrame(torus, { pitch: 0, yaw: 0 }, { ...grid, cellAspect });
  const xs: number[] = [];
  const ys: number[] = [];
  frame.forEach((row, y) => {
    row.forEach(({ ch }, x) => {
      if (ch !== ' ') {
        xs.push(x);
        ys.push(y);
      }
    });
  });
  const span = (v: number[]) => Math.max(...v) - Math.min(...v) + 1;
  expect(span(ys)).toBeGreaterThan(20);
  expect(Math.abs(span(xs) * cellAspect - span(ys))).toBeLessThanOrEqual(1);
  expect(frame[16]?.[32]?.ch).toBe(' ');
});

it('retains the first sample when two points on the face-on rim tie for depth', () => {
  const frame = renderFrame(torus, { pitch: 0, yaw: 0 }, grid);
  expect(frame[1]?.[30]).toEqual({ ch: '@', tone: 'fg' });
});
