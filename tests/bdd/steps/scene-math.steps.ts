import { expect } from '@playwright/test';
import { landBitmask } from '../../../scripts/globe-bitmask.ts';
import type { Frame } from '../../../src/lib/ascii/frame.ts';
import { field } from '../../../src/lib/ascii/scenes/field.ts';
import { globe } from '../../../src/lib/ascii/scenes/globe.ts';
import { Then, When } from './fixtures.ts';

let frames: Frame[];
When('the field draws all 54 steps on an uncompressed grid', () => {
  frames = Array.from({ length: 54 }, (_, i) =>
    field(i + 1, { columns: 53, rows: 54, cellAspect: 1 }),
  );
});

Then('the first 53 highlights visit different points on the curve', () => {
  const visited = new Set<number>();
  for (const frame of frames.slice(0, 53)) {
    const i = frame.flat().findIndex((cell) => cell.tone === 'accent');
    expect(i).toBeGreaterThanOrEqual(53);
    const x = i % 53;
    const y = 53 - Math.floor(i / 53);
    expect((x ** 3 + 7) % 53).toBe((y * y) % 53);
    visited.add(i);
  }
  expect(visited.size).toBe(53);
});

Then('the last highlights infinity with the previous two points still visible', () => {
  const last = frames.at(-1)?.flat();
  expect(last?.filter((cell) => cell.tone === 'accent')).toEqual([{ ch: 'O', tone: 'accent' }]);
  for (const prior of frames.slice(-3, -1)) {
    const index = prior.flat().findIndex((cell) => cell.tone === 'accent');
    expect(last?.[index]).toEqual({ ch: '+', tone: 'fg' });
  }
});

const globeGrid = { columns: 60, rows: 32, cellAspect: 0.6 };
When('the globe faces Africa and then South America', () => {
  const draw = globe(landBitmask());
  frames = [0, -1].map((yaw) => draw({ pitch: 0, yaw }, globeGrid));
});
Then('both views have shaded land and alternating ocean dots', () => {
  expect(frames[0]).not.toEqual(frames[1]);
  for (const frame of frames) {
    const glyphs = frame
      .flat()
      .map((c) => c.ch)
      .join('');
    expect(glyphs).toContain('. . .');
    expect(glyphs).toMatch(/[%@]/);
    expect(glyphs).toMatch(/[-=]/);
  }
});
Then('returning to the first rotation restores the same coastline', () => {
  expect(globe(landBitmask())({ pitch: 0, yaw: 0 }, globeGrid)).toEqual(frames[0]);
});
