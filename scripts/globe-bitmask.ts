// Build-only input, pinned in ADR-0124. Every feature in this release is a Polygon.
import { readFileSync } from 'node:fs';

// From the repository root, where every build runs: Astro moves this code when it bundles a page.
const SOURCE = 'scripts/ne_110m_land.geojson';

type Ring = [number, number][];
type Polygon = { geometry: { coordinates: Ring[] }; bbox: [number, number, number, number] };

// Crossing an edge switches between land and water, including at inland holes.
function inside(rings: Ring[], x: number, y: number): boolean {
  let land = false;
  for (const ring of rings) {
    let [a, b] = ring[0] as [number, number];
    for (const [c, d] of ring) {
      if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) land = !land;
      a = c;
      b = d;
    }
  }
  return land;
}

export function landBitmask(): Uint8Array {
  const { features }: { features: Polygon[] } = JSON.parse(readFileSync(SOURCE, 'utf8'));
  const bytes = new Uint8Array(900);
  for (const polygon of features) paint(bytes, polygon);
  return bytes;
}
function paint(bytes: Uint8Array, { geometry, bbox: [west, south, east, north] }: Polygon): void {
  for (let row = 0; row < 60; row++) {
    const y = 88.5 - 3 * row;
    if (y < south || y > north) continue;
    for (let col = 0; col < 120; col++) {
      const x = 3 * col - 178.5;
      if (x >= west && x <= east && inside(geometry.coordinates, x, y)) {
        const offset = row * 15 + (col >> 3);
        bytes[offset] = (bytes[offset] as number) | (128 >> (col % 8));
      }
    }
  }
}
