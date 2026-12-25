import { walk } from '../ec/field.ts';

/** The point k·G on show, and how long it has been there, in milliseconds. */
export type Step = Readonly<{ k: number; shown: number }>;

/** The step the page is built with. */
export const FIRST_STEP: Step = { k: 1, shown: 0 };

/** How long each point stays: slow enough to follow, and far below 3 changes a second (R-ASC-06). */
const STEP_MS = 800;

/** The point after k·G. After infinity, the identity, comes G again. */
export const nextStep = (k: number): number => (k % walk.length) + 1;

/** Whether k·G is the point at infinity, where the walk ends (R-CRY-16). */
export const isLast = (k: number): boolean => k === walk.length;

/** The walk after this many more milliseconds. */
export function walkOn({ k, shown }: Step, ms: number): Step {
  const total = shown + ms;
  return total < STEP_MS ? { k, shown: total } : { k: nextStep(k), shown: total - STEP_MS };
}
