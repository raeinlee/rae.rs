// G-BENCH's benchmark: one torus frame at 64×32. Owner-controlled (whitepaper §2.4, §6.1,
// R-ASC-09; ADR-0125). gates/scripts/bench.ts runs it and judges the median.

import { expect, test } from 'vitest';
import { renderFrame } from '../../src/lib/ascii/engine.ts';
import type { Frame } from '../../src/lib/ascii/frame.ts';
import { torus } from '../../src/lib/ascii/torus.ts';

// The size R-ASC-09 names, with the cell shape the home page uses (ADR-0123).
const grid = { columns: 64, rows: 32, cellAspect: 0.6 };

test('torus frame', async ({ bench }) => {
  // Each frame turns the torus a little, as the animation does.
  let yaw = 0;
  let frame: Frame = [];
  const draw = () => {
    yaw += 0.05;
    frame = renderFrame(torus, { pitch: 0.68, yaw }, grid);
  };
  // For at least a second and at least 100 frames, so a slow frame's median is steady too.
  await bench('64x32', draw).run({ time: 1000, iterations: 100 });
  expect(frame).toHaveLength(32);
  expect(frame.flat().filter((c) => c.ch !== ' ').length).toBeGreaterThan(300);
});
