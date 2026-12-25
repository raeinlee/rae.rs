// The 404 page's walk through the curve's points (R-CRY-16, R-ASC-04, R-ASC-07, ADR-0128). The
// loop and the fitting are the torus's.

import { renderFrame } from '../lib/ascii/engine.ts';
import { FULL_GRID } from '../lib/ascii/grid.ts';
import { field } from '../lib/ascii/scenes/field.ts';
import { FIRST_STEP, isLast, nextStep, walkOn } from '../lib/ascii/walk.ts';
import { createSpinner, fitter, showOnScreen, write } from './torus.ts';

export function startField(figure: HTMLElement): void {
  const stage = figure.querySelector('.frame') as HTMLElement;
  const pre = stage.querySelector('pre') as HTMLElement;
  let step = FIRST_STEP;
  let grid = FULL_GRID;
  const draw = () => write(pre, renderFrame(field, step.k, grid));

  const walker = createSpinner((ms) => {
    const { k } = step;
    step = walkOn(step, ms);
    if (step.k === k) return;
    draw();
    if (isLast(step.k)) walker.hold(true);
  });
  // The visitor's own step also ends the walk for good (WCAG 2.2.2).
  const forward = () => {
    walker.hold(true);
    step = { ...FIRST_STEP, k: nextStep(step.k) };
    draw();
  };

  // The scene's own description names the control, so no words are added (whitepaper §2.3).
  stage.setAttribute('role', 'application');
  stage.setAttribute('aria-label', figure.querySelector('.description')?.textContent ?? '');
  stage.tabIndex = 0;
  stage.addEventListener('click', forward);
  stage.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== ' ' && event.key !== 'Enter') return;
    // One step a press: a held key would race through the points.
    if (!event.repeat) forward();
    event.preventDefault();
  });
  const fit = fitter(pre, (fitted) => {
    grid = fitted;
    draw();
  });
  new ResizeObserver(fit).observe(pre);
  document.fonts.ready.then(fit);
  showOnScreen(stage, walker);
}
