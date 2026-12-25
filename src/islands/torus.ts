// The home page's torus, once the page has loaded (R-ASC-04, R-ASC-05, R-ASC-07, ADR-0127). Thin
// wiring: what to draw, when, and how far to turn is decided in src/lib/ascii/. The page is
// complete without this script, and nothing moves until the drawing is on screen.

import { type Drag, moveDrag, startDrag } from '../lib/ascii/drag.ts';
import { renderFrame } from '../lib/ascii/engine.ts';
import type { Frame, Rotation } from '../lib/ascii/frame.ts';
import { FULL_GRID, fitGrid, sameGrid } from '../lib/ascii/grid.ts';
import { FIRST_ROTATION, frameStep, keyTurn, spin, type Turn, turn } from '../lib/ascii/motion.ts';
import { toneRuns } from '../lib/ascii/runs.ts';
import { torus } from '../lib/ascii/torus.ts';

/** A scene the visitor turns: its first view, how it moves, and what it draws once it can. */
interface TurningScene {
  first: Rotation;
  turn: (rotation: Rotation, by: Turn) => Rotation;
  spin: (rotation: Rotation, ms: number) => Rotation;
  view: (rotation: Rotation, grid: typeof FULL_GRID) => Frame | undefined;
}

export function startTorus(figure: HTMLElement): void {
  const view: TurningScene['view'] = (rotation, grid) => renderFrame(torus, rotation, grid);
  startTurning(figure, { first: FIRST_ROTATION, turn, spin, view });
}

/**
 * Makes the drawing a control at once, so the Tab key's order never changes under a visitor. The
 * motion waits until some of the drawing is on screen. Returns what redraws the scene.
 */
export function startTurning(figure: HTMLElement, scene: TurningScene): () => void {
  const stage = figure.querySelector('.frame') as HTMLElement;
  const pre = stage.querySelector('pre') as HTMLElement;
  let rotation = scene.first;
  let grid = FULL_GRID;
  const draw = () => {
    const frame = scene.view(rotation, grid);
    if (frame) write(pre, frame);
  };

  const spinner = createSpinner((ms) => {
    rotation = scene.spin(rotation, ms);
    draw();
  });
  const move = (by: Turn) => {
    rotation = scene.turn(rotation, by);
    draw();
  };
  const fit = fitter(pre, (fitted) => {
    grid = fitted;
    draw();
  });

  // The scene's own description names the control, so no words are added (whitepaper §2.3).
  stage.setAttribute('role', 'application');
  stage.setAttribute('aria-label', figure.querySelector('.description')?.textContent ?? '');
  stage.tabIndex = 0;
  listenToKeys(stage, move, spinner.toggle);
  listenToPointer(stage, move, spinner);
  new ResizeObserver(fit).observe(pre);
  document.fonts.ready.then(fit);
  showOnScreen(stage, spinner);
  return draw;
}

/** Tells the loop whether some of the drawing is on screen. */
export function showOnScreen(stage: HTMLElement, spinner: Spinner): void {
  new IntersectionObserver((entries) => {
    spinner.show(entries.at(-1)?.isIntersecting === true);
  }).observe(stage);
}

/** Measures the drawing's place, and hands over the grid that fits when it is a different one. */
export function fitter(pre: HTMLElement, use: (grid: typeof FULL_GRID) => void): () => void {
  let grid = FULL_GRID;
  return () => {
    const fitted = fitGrid(pre.getBoundingClientRect(), characterSize(pre));
    if (sameGrid(fitted, grid)) return;
    grid = fitted;
    use(grid);
  };
}

interface Spinner {
  show: (onScreen: boolean) => void;
  hold: (held: boolean) => void;
  toggle: () => void;
}

/** The animation loop. It exists only while the scene is moving by itself. */
export function createSpinner(step: (ms: number) => void): Spinner {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = false;
  let held = false;
  let paused = false;
  let request = 0;
  let last: number | undefined;

  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    const ms = frameStep(last, now);
    if (ms === undefined) return;
    last = now;
    if (ms > 0) step(ms);
  };
  const update = () => {
    const turning = onScreen && !held && !paused && !document.hidden && !still.matches;
    if (turning === (request !== 0)) return;
    cancelAnimationFrame(request);
    last = undefined;
    request = turning ? requestAnimationFrame(tick) : 0;
  };

  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);
  return {
    show: (value) => {
      onScreen = value;
      update();
    },
    hold: (value) => {
      held = value;
      update();
    },
    toggle: () => {
      // Nothing is turning under reduced motion, so there is nothing to pause.
      if (!still.matches) paused = !paused;
      update();
    },
  };
}

function listenToKeys(stage: HTMLElement, move: (by: Turn) => void, toggle: () => void): void {
  stage.addEventListener('keydown', (event) => {
    // With a modifier the key belongs to the browser: Alt and Left goes back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const by = keyTurn(event.key);
    if (by) move(by);
    else if (event.key !== ' ' && event.key !== 'Enter') return;
    else if (!event.repeat) toggle();
    event.preventDefault();
  });
}

function listenToPointer(stage: HTMLElement, move: (by: Turn) => void, spinner: Spinner): void {
  let drag: Drag | undefined;
  let moved = false;

  stage.addEventListener('pointerdown', (event) => {
    // On a Mac, Control and click opens a menu, and the press may never end.
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    const touch = event.pointerType !== 'mouse';
    // A touch already belongs to the element it started on.
    if (!touch) stage.setPointerCapture(event.pointerId);
    drag = startDrag(event.clientX, event.clientY, touch);
    moved = false;
    spinner.hold(true);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || !event.isPrimary) return;
    const next = moveDrag(drag, event.clientX, event.clientY, stage.clientWidth);
    drag = next.drag;
    moved = drag.phase !== 'waiting';
    if (next.turn) move(next.turn);
  });
  const end = (event: PointerEvent) => {
    if (!drag || !event.isPrimary) return;
    drag = undefined;
    spinner.hold(false);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('lostpointercapture', end);
  // A click or a tap pauses the ring and starts it again (WCAG 2.2.2). The end of a drag isn't one.
  stage.addEventListener('click', () => {
    if (!moved) spinner.toggle();
  });
}

/** The size of one character, averaged over ten by ten so rounding hardly counts. */
function characterSize(pre: HTMLElement): { width: number; height: number } {
  const probe = document.createElement('span');
  probe.style.position = 'absolute';
  probe.textContent = Array(10).fill('0'.repeat(10)).join('\n');
  pre.append(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { width: width / 10, height: height / 10 };
}

/** Replaces the drawing with a frame, in the same elements the page was built with. */
export function write(pre: HTMLElement, frame: Frame): void {
  const nodes = toneRuns(frame).flatMap((runs, i) => [
    ...(i > 0 ? ['\n'] : []),
    ...runs.map(({ text, tone }) => {
      const span = document.createElement('span');
      span.className = tone;
      span.textContent = text;
      return span;
    }),
  ]);
  pre.replaceChildren(...nodes);
}
