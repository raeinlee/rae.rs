// The grid that fits its container at the measured character size (R-ASC-05).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FULL_GRID, fitGrid, sameGrid } from '../../../src/lib/ascii/grid.ts';

describe('the fitted grid', () => {
  it('is the grid the page was built with when the characters are the expected size', () => {
    expect(FULL_GRID).toEqual({ columns: 64, rows: 32, cellAspect: 0.6 });
    // The two layouts: 320 and 192 px wide, 2.55% of that for the characters.
    expect(fitGrid({ width: 320, height: 266.67 }, { width: 4.896, height: 8.16 })).toEqual(
      FULL_GRID,
    );
    expect(fitGrid({ width: 192, height: 160 }, { width: 2.9376, height: 4.896 })).toEqual(
      FULL_GRID,
    );
  });

  it('ignores rounding in the measured shape, so the built frame stays as it is', () => {
    expect(fitGrid({ width: 192, height: 160 }, { width: 3, height: 4.896 })).toEqual(FULL_GRID);
  });

  it('uses fewer characters when the browser makes them larger', () => {
    expect(fitGrid({ width: 192, height: 160 }, { width: 6, height: 10 })).toEqual({
      columns: 32,
      rows: 16,
      cellAspect: 0.6,
    });
  });

  it('uses the measured shape when a font is wider or narrower', () => {
    expect(fitGrid({ width: 320, height: 266 }, { width: 5, height: 10 }).cellAspect).toBe(0.5);
  });

  it.each([
    [0, 0],
    [Number.NaN, 8],
    [5, 0],
  ])('falls back to the built grid when a character measures %d by %d', (width, height) => {
    expect(fitGrid({ width: 320, height: 266 }, { width, height })).toEqual(FULL_GRID);
  });

  it('always fits, and never draws more than the built grid', () => {
    const size = fc.double({ min: 0.5, max: 2000, noNaN: true });
    const cell = fc.double({ min: 1, max: 40, noNaN: true });
    fc.assert(
      fc.property(size, size, cell, cell, (width, height, w, h) => {
        const { columns, rows } = fitGrid({ width, height }, { width: w, height: h });
        expect(columns).toBeGreaterThanOrEqual(1);
        expect(rows).toBeGreaterThanOrEqual(1);
        expect(columns).toBeLessThanOrEqual(64);
        expect(rows).toBeLessThanOrEqual(32);
        if (columns > 1) expect(columns * w).toBeLessThanOrEqual(width + 0.01 * w + 1e-6);
        if (rows > 1) expect(rows * h).toBeLessThanOrEqual(height + 0.01 * h + 1e-6);
      }),
    );
  });
});

it('compares grids by what they hold', () => {
  expect(sameGrid(FULL_GRID, { ...FULL_GRID })).toBe(true);
  expect(sameGrid(FULL_GRID, { ...FULL_GRID, columns: 1 })).toBe(false);
  expect(sameGrid(FULL_GRID, { ...FULL_GRID, rows: 1 })).toBe(false);
  expect(sameGrid(FULL_GRID, { ...FULL_GRID, cellAspect: 1 })).toBe(false);
});
