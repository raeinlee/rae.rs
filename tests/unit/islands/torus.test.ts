// The torus island's wiring (src/islands/torus.ts), with stand-ins for the few browser parts it
// uses, so when it asks for animation frames can be checked step by step. The real browsers are
// covered by features/ascii/moving-torus.feature.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startTorus } from '../../../src/islands/torus.ts';

/** The parts of an element the island uses. */
class FakeElement extends EventTarget {
  attributes = new Map<string, string>();
  children: (FakeElement | string)[] = [];
  parts: Record<string, FakeElement> = {};
  style: Record<string, string> = {};
  className = '';
  tabIndex = -1;
  clientWidth = 200;
  captured: number[] = [];
  size = { width: 320, height: 266 };
  #text = '';

  get textContent(): string {
    const inside = this.children.map((c) => (typeof c === 'string' ? c : c.textContent));
    return this.#text + inside.join('');
  }
  set textContent(text: string) {
    this.#text = text;
  }
  querySelector(selector: string) {
    return this.parts[selector] ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  setPointerCapture(id: number) {
    this.captured.push(id);
  }
  getBoundingClientRect() {
    return this.size;
  }
  append() {}
  remove() {}
  replaceChildren(...children: (FakeElement | string)[]) {
    this.children = children;
  }
}

class FakeDocument extends EventTarget {
  hidden = false;
  fonts = { ready: Promise.resolve() };
  /** What ten by ten characters measure. */
  probe = { width: 48.96, height: 81.6 };
  createElement() {
    const made = new FakeElement();
    made.size = this.probe;
    return made;
  }
}

let page: FakeDocument;
let still: EventTarget & { matches: boolean };
let figure: FakeElement;
let stage: FakeElement;
let pre: FakeElement;
let see: (...onScreen: boolean[]) => void;
let resize: () => void;
/** The animation frames asked for and not yet run or cancelled. */
let frames: Map<number, (now: number) => void>;
let now: number;

/** Runs the frames asked for so far, this many ms later. */
function pass(ms: number): void {
  now += ms;
  const due = [...frames.values()];
  frames.clear();
  for (const frame of due) frame(now);
}

const send = (type: string, fields: object = {}) => {
  const event = Object.assign(new Event(type, { cancelable: true }), fields);
  stage.dispatchEvent(event);
  return event;
};
const pointer = (type: string, clientX: number, clientY: number, fields: object = {}) =>
  send(type, {
    isPrimary: true,
    button: 0,
    pointerId: 1,
    pointerType: 'mouse',
    clientX,
    clientY,
    ...fields,
  });

beforeEach(() => {
  page = new FakeDocument();
  still = Object.assign(new EventTarget(), { matches: false });
  [figure, stage, pre] = [new FakeElement(), new FakeElement(), new FakeElement()];
  const description = new FakeElement();
  description.textContent = 'described';
  figure.parts = { '.frame': stage, '.description': description };
  stage.parts = { pre };
  pre.textContent = '';
  frames = new Map();
  now = 1000;
  let id = 0;
  vi.stubGlobal('document', page);
  vi.stubGlobal('matchMedia', () => still);
  vi.stubGlobal('requestAnimationFrame', (frame: (now: number) => void) => {
    id += 1;
    frames.set(id, frame);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (request: number) => frames.delete(request));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(tell: (entries: { isIntersecting: boolean }[]) => void) {
        see = (...all) => tell(all.map((isIntersecting) => ({ isIntersecting })));
      }
      observe() {}
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(tell: () => void) {
        resize = tell;
      }
      observe() {}
    },
  );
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
