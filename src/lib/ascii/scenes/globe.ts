import type { Cell, Rotation, Scene } from '../frame.ts';

const blank: Cell = { ch: ' ', tone: 'muted' };
const ramp = '-=+*#%@';

// Inverse orthographic projection. Pitch and yaw locate the center latitude and longitude.
export function globe(bitmask: Uint8Array): Scene<Rotation> {
  return ({ pitch, yaw }, { columns, rows, cellAspect }) => {
    const radius = Math.min(columns * cellAspect, rows) / 2;
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    function sample(row: number, col: number): Cell {
      const x = ((col + 0.5 - columns / 2) * cellAspect) / radius;
      const y = (rows / 2 - row - 0.5) / radius;
      const z = Math.sqrt(1 - x * x - y * y);
      if (Number.isNaN(z)) return blank;
      const longitude = Math.atan2(x, z * cos - y * sin) + yaw;
      const latitude = Math.asin(Math.max(-1, Math.min(1, y * cos + z * sin)));
      const u = Math.floor(60 + (longitude * 60) / Math.PI);
      const v = Math.min(59, Math.floor(30 - (latitude * 60) / Math.PI));
      const index = v * 120 + (((u % 120) + 120) % 120);
      if ((bitmask[index >> 3] as number) & (128 >> (index % 8))) {
        return { ch: ramp.charAt(Math.round(z * 6)), tone: 'fg' };
      }
      return row % 2 === col % 2 ? { ch: '.', tone: 'muted' } : blank;
    }
    return Array.from({ length: rows }, (_, r) =>
      Array.from({ length: columns }, (_, c) => sample(r, c)),
    );
  };
}
