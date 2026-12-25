import type { Rotation } from './frame.ts';
import { FULL_GRID } from './grid.ts';
import { SPEED, type Turn } from './motion.ts';

/** The view the page is built with: Europe and Africa. Pitch and yaw are the center's latitude and longitude. */
export const FIRST_VIEW: Rotation = { pitch: 0.35, yaw: 0.26 };

/** Close enough to see each pole, and far enough that a drag across there doesn't whirl. */
const HIGHEST = 1.3;
/** A drag is measured by the width of its box, and the globe is only as wide as the box is tall. */
const WIDER = (FULL_GRID.columns * FULL_GRID.cellAspect) / FULL_GRID.rows;

/** Moves the ground at the center with the finger. North stays up (R-ASC-07). */
export const turnGlobe = ({ pitch, yaw }: Rotation, { across, down }: Turn): Rotation => ({
  pitch: Math.max(-HIGHEST, Math.min(HIGHEST, pitch + down * WIDER)),
  // Circles of latitude shrink toward the poles, so the same distance there is more degrees.
  yaw: yaw - (across * WIDER) / Math.cos(pitch),
});

/** The slow turn the globe makes by itself, eastward like the Earth. */
export const spinGlobe = ({ pitch, yaw }: Rotation, ms: number): Rotation => ({
  pitch,
  yaw: yaw - (SPEED * ms) / 1000,
});
