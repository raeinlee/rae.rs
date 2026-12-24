import type { Grid } from './frame.ts';

type Size = Readonly<{ width: number; height: number }>;

/** The grid the page is built with, and the largest the engine draws. */
export const FULL_GRID: Grid = { columns: 64, rows: 32, cellAspect: 0.6 };

/** A measured shape this close to the built one is rounding: redrawing would change nothing seen. */
const ROUNDING = 0.03;
/** The part of a character that may be missing from a measured box, for the same reason. */
const SLACK = 0.01;

const count = (box: number, cell: number, most: number) =>
  Math.max(1, Math.min(most, Math.floor(box / cell + SLACK)));

/** The grid that fits a box at the measured size of one character (R-ASC-05). */
export function fitGrid(box: Size, cell: Size): Grid {
  if (!(cell.width > 0 && cell.height > 0)) return FULL_GRID;
  const measured = cell.width / cell.height;
  const expected = FULL_GRID.cellAspect;
  return {
    columns: count(box.width, cell.width, FULL_GRID.columns),
    rows: count(box.height, cell.height, FULL_GRID.rows),
    cellAspect: Math.abs(measured / expected - 1) <= ROUNDING ? expected : measured,
  };
}

export const sameGrid = (a: Grid, b: Grid): boolean =>
  a.columns === b.columns && a.rows === b.rows && a.cellAspect === b.cellAspect;
