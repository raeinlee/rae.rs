// The globe island's own part (src/islands/globe.ts): waiting for its coastlines. Turning, resting
// and pausing are the torus's wiring, which torus.test.ts covers.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { landBitmask } from '../../../scripts/globe-bitmask.ts';
import { startGlobe } from '../../../src/islands/globe.ts';
import { FIRST_VIEW, turnGlobe } from '../../../src/lib/ascii/globe-motion.ts';
import { FULL_GRID } from '../../../src/lib/ascii/grid.ts';
import { keyTurn, type Turn } from '../../../src/lib/ascii/motion.ts';
import { globe } from '../../../src/lib/ascii/scenes/globe.ts';
import { GET } from '../../../src/pages/globe-bitmask.bin.ts';
import { FakeElement, figure, openPage, pass, pre, see, send, stage } from './fake-page.ts';

const textOf = (view: typeof FIRST_VIEW) =>
  globe(landBitmask())(view, FULL_GRID)
    .map((row) => row.map((cell) => cell.ch).join(''))
    .join('\n');

let answer: (response: Response) => void;
let started: Promise<void>;
let asked: string[];

beforeEach(() => {
  openPage();
  asked = [];
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address);
    return new Promise<Response>((done) => {
      answer = done;
    });
  });
  figure.parts.link = Object.assign(new FakeElement(), { href: '/base/land' });
  started = startGlobe(figure as unknown as HTMLElement);
});
afterEach(() => vi.unstubAllGlobals());

it('is a control at once, and keeps the built frame until its coastlines arrive', async () => {
  expect(stage.tabIndex).toBe(0);
  expect(asked).toEqual(['/base/land']);
  see(true);
  pass(0);
  pass(100);
  expect(pre.children).toEqual([]);
  answer(GET());
  await started;
  expect(pre.textContent).toBe(textOf(FIRST_VIEW));
  pass(100);
  pass(100);
  expect(pre.textContent).not.toBe(textOf(FIRST_VIEW));
});

it('shows what the visitor turned while the coastlines loaded', async () => {
  send('keydown', { key: 'ArrowUp' });
  answer(GET());
  await started;
  expect(pre.textContent).toBe(textOf(turnGlobe(FIRST_VIEW, keyTurn('ArrowUp') as Turn)));
});

it('stays the built frame when the coastlines are missing', async () => {
  answer(new Response('not here', { status: 404 }));
  await started;
  send('keydown', { key: 'ArrowUp' });
  expect(pre.children).toEqual([]);
});
