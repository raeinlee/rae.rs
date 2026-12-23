import type { RenderFrame } from './frame.ts';

export const renderFrame: RenderFrame = (scene, state, grid) => scene(state, grid);
