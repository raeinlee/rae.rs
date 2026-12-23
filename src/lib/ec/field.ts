// Educational drawing only (R-ASC-10). Never use this toy group for cryptography.
// null is the point at infinity. Inputs are points on y² = x³ + 7 over F53.
export type Point = Readonly<{ x: number; y: number }> | null;
const mod = (n: number) => ((n % 53) + 53) % 53;

export function add(p: Point, q: Point): Point {
  if (!p) return q;
  if (!q) return p;
  const tangent = p.x === q.x;
  if (tangent && mod(p.y + q.y) === 0) return null;
  const dy = tangent ? 3 * p.x * p.x : q.y - p.y;
  const dx = tangent ? 2 * p.y : q.x - p.x;
  // A nonvertical line has exactly one slope in this small field.
  const slope = Array(53).findIndex((_, m) => mod(dx * m - dy) === 0);
  const x = mod(slope * slope - p.x - q.x);
  return { x, y: mod(slope * (p.x - x) - p.y) };
}

const G = { x: 2, y: 11 };
function orbit(): Point[] {
  let current: Point = null;
  return Array.from({ length: 54 }, () => {
    current = add(current, G);
    return current;
  });
}

/** Frame k (1 through 54) highlights walk[k - 1]. */
export const walk: readonly Point[] = orbit();
