import type { Rotation } from './frame.ts';

/** How far to turn, in radians: the side facing the reader moves right and down. */
export type Turn = Readonly<{ across: number; down: number }>;

/** The view the page is built with, and where the motion starts. */
export const FIRST_ROTATION: Rotation = { pitch: 0.68, yaw: -0.44 };

/** The least time between two frames: 20 frames a second at most (R-ASC-04). */
export const FRAME_MS = 50;
/** The most a single frame turns for, so a stalled page doesn't jump when it goes on. */
const LONGEST_MS = 100;
/** Radians a second: one full turn in about 25 seconds. */
export const SPEED = 0.25;
const KEY_STEP = 0.1;

/** The time a frame due now turns for, or undefined when it is too soon for another. */
export function frameStep(last: number | undefined, now: number): number | undefined {
  if (last === undefined) return 0;
  const elapsed = now - last;
  return elapsed < FRAME_MS ? undefined : Math.min(elapsed, LONGEST_MS);
}

/**
 * Turns the ring about the screen's own axes, so a drag moves it the same way from every angle.
 * A ring looks the same however it turns about its own axis, so where that axis points is all that
 * has to be kept, and pitch and yaw can always say it.
 */
export function turn({ pitch, yaw }: Rotation, { across, down }: Turn): Rotation {
  const x = Math.cos(pitch) * Math.sin(yaw);
  const y = -Math.sin(pitch);
  const z = Math.cos(pitch) * Math.cos(yaw);
  const lower = y * Math.cos(down) + z * Math.sin(down);
  const nearer = z * Math.cos(down) - y * Math.sin(down);
  return {
    pitch: Math.asin(Math.max(-1, Math.min(1, -lower))),
    yaw: Math.atan2(x, nearer) + across,
  };
}

/** The slow turn the ring makes by itself in this many milliseconds. */
export const spin = (rotation: Rotation, ms: number): Rotation =>
  turn(rotation, { across: (SPEED * ms) / 1000, down: 0 });

const KEYS = new Map<string, Turn>([
  ['ArrowLeft', { across: -KEY_STEP, down: 0 }],
  ['ArrowRight', { across: KEY_STEP, down: 0 }],
  ['ArrowUp', { across: 0, down: -KEY_STEP }],
  ['ArrowDown', { across: 0, down: KEY_STEP }],
]);

/** The turn an arrow key asks for, or undefined for any other key. */
export const keyTurn = (key: string): Turn | undefined => KEYS.get(key);
