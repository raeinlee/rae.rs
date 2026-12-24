import type { Turn } from './motion.ts';

/** One press, from when it starts until it ends. */
export type Drag = Readonly<{
  x: number;
  y: number;
  touch: boolean;
  /** `scrolling` is a swipe left to the page: it never turns the ring (R-ASC-07). */
  phase: 'waiting' | 'turning' | 'scrolling';
}>;

/** How far a press moves, in CSS pixels, before it is a drag and not a tap or a click. */
const TOUCH_THRESHOLD = 10;
const MOUSE_THRESHOLD = 4;

export const startDrag = (x: number, y: number, touch: boolean): Drag => ({
  x,
  y,
  touch,
  phase: 'waiting',
});

/** Follows the press to a new point. `width` is the drawing's, so the ring keeps up with it. */
export function moveDrag(
  drag: Drag,
  x: number,
  y: number,
  width: number,
): { drag: Drag; turn?: Turn } {
  const dx = x - drag.x;
  const dy = y - drag.y;
  if (drag.phase === 'scrolling') return { drag };
  if (drag.phase === 'turning') {
    return { drag: { ...drag, x, y }, turn: { across: (2 * dx) / width, down: (2 * dy) / width } };
  }
  const threshold = drag.touch ? TOUCH_THRESHOLD : MOUSE_THRESHOLD;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return { drag };
  const phase = drag.touch && Math.abs(dy) >= Math.abs(dx) ? 'scrolling' : 'turning';
  return { drag: { ...drag, x, y, phase } };
}
