import type { Cell, Rotation, Scene } from './frame.ts';

const ramp = '.,-~:;=!*#$@';
const blank: Cell = { ch: ' ', tone: 'muted' };

// Sample both circles once. The major radius is 2 and the tube radius is 1.
function circle(length: number) {
  return Array.from({ length }, (_, i) => {
    const angle = (2 * Math.PI * i) / length;
    return { cos: Math.cos(angle), sin: Math.sin(angle) };
  });
}
const ring = circle(256);
const tube = circle(96);

// Unit light points up, left and toward the reader. Screen y increases downward.
function shade(x: number, y: number, z: number): Cell {
  const light = Math.max(0, (-x - 2 * y + 2 * z) / 3);
  const ch = ramp.charAt(Math.round(light * (ramp.length - 1)));
  return { ch, tone: '.,-~:'.includes(ch) ? 'muted' : 'fg' };
}

export const torus: Scene<Rotation> = ({ pitch, yaw }, { columns, rows, cellAspect }) => {
  const frame = Array.from({ length: rows }, () => Array<Cell>(columns).fill(blank));
  const depth = new Float64Array(columns * rows).fill(-Infinity);
  // Fit the bounding sphere with a small margin.
  const scale = (Math.min(columns * cellAspect, rows) * 0.98) / 6;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  for (const { cos: u, sin: v } of ring) {
    for (const { cos: c, sin: s } of tube) {
      const x = (2 + c) * u;
      const y = (2 + c) * v * cp - s * sp;
      const z = (2 + c) * v * sp + s * cp;
      const col = Math.floor(columns / 2 + ((x * cy + z * sy) * scale) / cellAspect);
      const row = Math.floor(rows / 2 + y * scale);
      const i = row * columns + col;
      const distance = z * cy - x * sy;
      if (distance > (depth[i] as number)) {
        depth[i] = distance;
        const nx = c * u,
          ny = c * v * cp - s * sp,
          nz = c * v * sp + s * cp;
        (frame[row] as Cell[])[col] = shade(nx * cy + nz * sy, ny, nz * cy - nx * sy);
      }
    }
  }
  return frame;
};
