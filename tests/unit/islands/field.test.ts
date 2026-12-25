// The 404 page's island (src/islands/field.ts): when it walks, and what ends the walk.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startField } from '../../../src/islands/field.ts';
import { FULL_GRID } from '../../../src/lib/ascii/grid.ts';
import { field } from '../../../src/lib/ascii/scenes/field.ts';
import {
  figure,
  frames,
  openPage,
  page,
  pass,
  pre,
  resize,
  see,
  send,
  stage,
  still,
} from './fake-page.ts';

const textOf = (k: number) =>
  field(k, FULL_GRID)
    .map((row) => row.map((cell) => cell.ch).join(''))
    .join('\n');
const wait = (ms: number) => {
  for (let passed = 0; passed < ms; passed += 100) pass(100);
};

beforeEach(() => {
  openPage();
  startField(figure as unknown as HTMLElement);
});
afterEach(() => vi.unstubAllGlobals());

it('is a control from the start, named by the description, and walks once it is on screen', () => {
  expect(stage.tabIndex).toBe(0);
  expect(stage.attributes.get('role')).toBe('application');
  expect(stage.attributes.get('aria-label')).toBe('described');
  expect(frames.size).toBe(0);
  see(true);
  pass(0);
  wait(700);
  expect(pre.children).toEqual([]);
  wait(100);
  expect(pre.textContent).toBe(textOf(2));
});

it('names the control with nothing when the scene has no description', () => {
  delete figure.parts['.description'];
  startField(figure as unknown as HTMLElement);
  expect(stage.attributes.get('aria-label')).toBe('');
});

it('ends at the point at infinity, and a step from there starts again at G', () => {
  see(true);
  pass(0);
  wait(53 * 800);
  expect(pre.textContent).toBe(textOf(54));
  expect(frames.size).toBe(0);
  send('click');
  expect(pre.textContent).toBe(textOf(1));
  expect(frames.size).toBe(0);
});

it('steps forward with a click, Space or Enter, once per press, and never walks on by itself', () => {
  see(true);
  send('click');
  expect(pre.textContent).toBe(textOf(2));
  expect(frames.size).toBe(0);
  expect(send('keydown', { key: ' ' }).defaultPrevented).toBe(true);
  expect(send('keydown', { key: ' ', repeat: true }).defaultPrevented).toBe(true);
  expect(pre.textContent).toBe(textOf(3));
  send('keydown', { key: 'Enter' });
  expect(pre.textContent).toBe(textOf(4));
  see(false);
  see(true);
  expect(frames.size).toBe(0);
});

it('steps under reduced motion, which also means it never walks later', () => {
  still.matches = true;
  see(true);
  expect(frames.size).toBe(0);
  send('click');
  expect(pre.textContent).toBe(textOf(2));
  still.matches = false;
  still.dispatchEvent(new Event('change'));
  expect(frames.size).toBe(0);
});

it('leaves other keys and shortcuts to the browser', () => {
  for (const key of ['Tab', 'ArrowDown']) {
    expect(send('keydown', { key }).defaultPrevented).toBe(false);
  }
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    expect(send('keydown', { key: 'Enter', [modifier]: true }).defaultPrevented).toBe(false);
  }
  expect(pre.children).toEqual([]);
});

it('uses fewer characters when they are larger', () => {
  page.probe = { width: 100, height: 166.7 };
  resize();
  expect(pre.textContent.split('\n')).toHaveLength(15);
});
