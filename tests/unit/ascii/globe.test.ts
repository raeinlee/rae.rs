import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { landBitmask } from '../../../scripts/globe-bitmask.ts';
import { globe } from '../../../src/lib/ascii/scenes/globe.ts';

const mask = landBitmask();
it('matches all 7,200 independently sampled centers of the Natural Earth polygons', () => {
  expect(mask.length).toBe(900);
  expect(createHash('sha256').update(mask).digest('hex')).toBe(
    '9b020f6d8dce28274a4e191e1780c5c27bd5528977d84201949ebffd2376d0ba',
  );
});

it('alternates ocean dots and shades land from rim to center', () => {
  const grid = { columns: 101, rows: 101, cellAspect: 1 };
  const view = { pitch: 0, yaw: 0 };
  const sea = globe(new Uint8Array(900))(view, grid);
  expect(sea[50]?.slice(49, 52)).toEqual([
    { ch: ' ', tone: 'muted' },
    { ch: '.', tone: 'muted' },
    { ch: ' ', tone: 'muted' },
  ]);
  const land = globe(new Uint8Array(900).fill(255))(view, grid);
  expect(land[50]?.[50]).toEqual({ ch: '@', tone: 'fg' });
  expect(new Set(land.flat().map((c) => c.ch))).toEqual(new Set(' -=+*#%@'));
  expect(land[0]?.[0]).toEqual({ ch: ' ', tone: 'muted' });
});

it('centers the view on the intended land or water even across the date line and poles', () => {
  for (const [pitch, yaw, land] of [
    [90, 0, false],
    [-90, 0, true],
    [0, 180, false],
    [0, -540, false],
    [20, 380, true],
    [0, -60, true],
  ] as const) {
    expect(
      globe(mask)(
        { pitch: (pitch * Math.PI) / 180, yaw: (yaw * Math.PI) / 180 },
        { columns: 1, rows: 1, cellAspect: 1 },
      )[0]?.[0]?.ch,
    ).toBe(land ? '@' : '.');
  }
});

it('fits the sphere to the narrower axis after accounting for cell aspect', () => {
  const frame = globe(new Uint8Array(900).fill(255))(
    { pitch: 0, yaw: 0 },
    { columns: 21, rows: 21, cellAspect: 0.5 },
  );
  expect(frame[10]?.filter((c) => c.tone === 'fg')).toHaveLength(21);
  expect(frame.filter((row) => row[10]?.tone === 'fg')).toHaveLength(11);
});
