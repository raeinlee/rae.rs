import { expect, it } from 'vitest';
import { field } from '../../../src/lib/ascii/scenes/field.ts';
import { walk } from '../../../src/lib/ec/field.ts';

it('plots only curve points, with a two-step trail and a distinct identity', () => {
  for (const [i, p] of walk.entries()) {
    const frame = field(i + 1, { columns: 53, rows: 54, cellAspect: 1 });
    const marks = frame.flat().filter((c) => c.ch !== ' ');
    expect(frame[0]?.[0]).toEqual({ ch: ' ', tone: 'muted' });
    expect(marks.filter((c) => c.tone === 'muted')).toHaveLength(53 - Math.min(i, 2));
    expect(marks).toHaveLength(54);
    expect(marks.filter((c) => c.tone === 'accent')).toHaveLength(1);
    expect(marks.filter((c) => c.tone === 'fg')).toHaveLength(Math.min(i, 2));
    expect(p ? frame[53 - p.y]?.[p.x] : frame[0]?.[26]).toEqual({
      ch: p ? '@' : 'O',
      tone: 'accent',
    });
    checkPoints(frame);
  }
});
function checkPoints(frame: ReturnType<typeof field>) {
  for (const [y, row] of frame.entries()) {
    for (const [x, cell] of row.entries()) {
      if (cell.ch === ' ') continue;
      if (y === 0) expect(cell.ch).toBe('O');
      else expect(((53 - y) ** 2 - x ** 3 - 7) % 53 === 0).toBe(true);
    }
  }
}

it('keeps the latest point when every mark shares one cell', () => {
  expect(field(2, { rows: 1, columns: 1, cellAspect: 0.6 })).toEqual([
    [{ ch: '@', tone: 'accent' }],
  ]);
  expect(field(54, { rows: 1, columns: 1, cellAspect: 0.6 })).toEqual([
    [{ ch: 'O', tone: 'accent' }],
  ]);
});
