// The about page's globe (R-ASC-04, R-ASC-07, ADR-0128). It turns, rests and pauses with the
// torus's own wiring. Until its coastlines arrive, it stays the frame the page was built with.

import { renderFrame } from '../lib/ascii/engine.ts';
import { FIRST_VIEW, spinGlobe, turnGlobe } from '../lib/ascii/globe-motion.ts';
import { globe } from '../lib/ascii/scenes/globe.ts';
import { startTurning } from './torus.ts';

export async function startGlobe(figure: HTMLElement): Promise<void> {
  let land: ReturnType<typeof globe> | undefined;
  const draw = startTurning(figure, {
    first: FIRST_VIEW,
    turn: turnGlobe,
    spin: (view, ms) => (land ? spinGlobe(view, ms) : view),
    view: (view, grid) => land && renderFrame(land, view, grid),
  });
  const file = figure.querySelector('link') as HTMLLinkElement;
  const response = await fetch(file.href);
  if (!response.ok) return;
  land = globe(new Uint8Array(await response.arrayBuffer()));
  // What the visitor did while it loaded.
  draw();
}
