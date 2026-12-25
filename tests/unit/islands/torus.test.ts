// The torus island's wiring (src/islands/torus.ts), with stand-ins for the few browser parts it
// uses, so when it asks for animation frames can be checked step by step. The real browsers are
// covered by features/ascii/moving-torus.feature.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startTorus } from '../../../src/islands/torus.ts';
import {
  figure,
  frames,
  openPage,
  page,
  pass,
  pointer,
  pre,
  resize,
  see,
  send,
  stage,
  still,
} from './fake-page.ts';

beforeEach(() => {
  openPage();
  startTorus(figure as unknown as HTMLElement);
});
afterEach(() => vi.unstubAllGlobals());

it('is a control from the start, and moves only once the drawing is on screen', () => {
  expect(stage.tabIndex).toBe(0);
  expect(stage.attributes.get('aria-label')).toBe('described');
  see(false);
  expect(frames.size).toBe(0);
  see(false, true);
  expect(frames.size).toBe(1);
});

it('names the control with nothing when the scene has no description', () => {
  delete figure.parts['.description'];
  startTorus(figure as unknown as HTMLElement);
  expect(stage.attributes.get('aria-label')).toBe('');
});

it('draws at most every 50 ms', () => {
  see(true);
  pass(0);
  pass(49);
  expect(pre.children).toEqual([]);
  pass(1);
  const first = pre.textContent;
  expect(first.split('\n')).toHaveLength(32);
  pass(20);
  expect(pre.textContent).toBe(first);
});

it('runs no loop while off screen, hidden, or asked for less motion, and one loop otherwise', () => {
  see(true);
  see(true);
  expect(frames.size).toBe(1);
  see(false);
  expect(frames.size).toBe(0);
  see(true);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(frames.size).toBe(0);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(frames.size).toBe(1);
  still.matches = true;
  still.dispatchEvent(new Event('change'));
  expect(frames.size).toBe(0);
});

it('pauses and goes on with a click, Space or Enter, once per press', () => {
  see(true);
  send('click');
  expect(frames.size).toBe(0);
  send('click');
  expect(frames.size).toBe(1);
  expect(send('keydown', { key: ' ' }).defaultPrevented).toBe(true);
  expect(send('keydown', { key: ' ', repeat: true }).defaultPrevented).toBe(true);
  expect(frames.size).toBe(0);
  send('keydown', { key: 'Enter' });
  expect(frames.size).toBe(1);
});

it('has nothing to pause under reduced motion, so a click there changes nothing later', () => {
  still.matches = true;
  see(true);
  send('click');
  still.matches = false;
  still.dispatchEvent(new Event('change'));
  expect(frames.size).toBe(1);
});

it('turns with the arrow keys, and leaves other keys and shortcuts to the browser', () => {
  still.matches = true;
  see(true);
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    expect(send('keydown', { key: 'ArrowLeft', [modifier]: true }).defaultPrevented).toBe(false);
  }
  expect(send('keydown', { key: 'Tab' }).defaultPrevented).toBe(false);
  expect(pre.children).toEqual([]);
  expect(send('keydown', { key: 'ArrowLeft' }).defaultPrevented).toBe(true);
  expect(pre.textContent).not.toBe('');
});

it('stops turning by itself while held, follows the mouse, then goes on', () => {
  see(true);
  pointer('pointerdown', 0, 0);
  expect(stage.captured).toEqual([1]);
  expect(frames.size).toBe(0);
  pointer('pointermove', 5, 0);
  expect(pre.children).toEqual([]);
  pointer('pointermove', 50, 0);
  const dragged = pre.textContent;
  expect(dragged).not.toBe('');
  pointer('pointermove', 90, 0, { isPrimary: false });
  pointer('pointerup', 90, 0, { isPrimary: false });
  expect(pre.textContent).toBe(dragged);
  expect(frames.size).toBe(0);
  pointer('pointerup', 50, 0);
  pointer('lostpointercapture', 50, 0);
  send('click');
  expect(frames.size).toBe(1);
  pointer('pointermove', 90, 0);
  expect(pre.textContent).toBe(dragged);
});

it('leaves a touch to the browser, which may take it over to scroll', () => {
  see(true);
  pointer('pointerdown', 0, 0, { pointerType: 'touch' });
  expect(stage.captured).toEqual([]);
  pointer('pointermove', 2, 30, { pointerType: 'touch' });
  pointer('pointercancel', 2, 30, { pointerType: 'touch' });
  expect(pre.children).toEqual([]);
  expect(frames.size).toBe(1);
});

it('ignores other buttons, other fingers, and the press that opens a menu on a Mac', () => {
  see(true);
  pointer('pointerdown', 0, 0, { button: 2 });
  pointer('pointerdown', 0, 0, { isPrimary: false });
  pointer('pointerdown', 0, 0, { ctrlKey: true });
  expect(frames.size).toBe(1);
});

it('redraws only when a different number of characters fits', async () => {
  still.matches = true;
  see(true);
  resize();
  await page.fonts.ready;
  expect(pre.children).toEqual([]);
  page.probe = { width: 100, height: 166.7 };
  resize();
  expect(pre.textContent.split('\n')).toHaveLength(15);
});
