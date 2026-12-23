import { type Point, walk } from '../../ec/field.ts';
import type { Cell, Scene } from '../frame.ts';

// k runs from 1 (G) to 54 (infinity). Reserve the top row for the identity.
// At low resolutions draw the latest point last so it always wins a collision.
export const field: Scene<number> = (k, { columns, rows }) => {
  const frame = Array.from({ length: rows }, () =>
    Array<Cell>(columns).fill({ ch: ' ', tone: 'muted' }),
  );
  function draw(p: Point, tone: Cell['tone'], glyph: string) {
    const x = p ? Math.round((p.x * (columns - 1)) / 52) : Math.floor(columns / 2);
    const y = p ? rows - 1 - Math.round((p.y * Math.max(rows - 2, 0)) / 52) : 0;
    const row = frame[y] as Cell[];
    row[x] = { ch: p ? glyph : 'O', tone };
  }
  for (const point of walk) draw(point, 'muted', '.');
  for (const point of walk.slice(Math.max(0, k - 3), k - 1)) draw(point, 'fg', '+');
  draw(walk[k - 1] as Point, 'accent', '@');
  return frame;
};
