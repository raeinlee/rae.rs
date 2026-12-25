// Stand-ins for the few browser parts the islands use, so when they ask for animation frames can be
// checked step by step.

import { vi } from 'vitest';

/** The parts of an element the island uses. */
export class FakeElement extends EventTarget {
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

export class FakeDocument extends EventTarget {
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

export let page: FakeDocument;
export let still: EventTarget & { matches: boolean };
export let figure: FakeElement;
export let stage: FakeElement;
export let pre: FakeElement;
export let see: (...onScreen: boolean[]) => void;
export let resize: () => void;
/** The animation frames asked for and not yet run or cancelled. */
export let frames: Map<number, (now: number) => void>;
export let now: number;

/** Runs the frames asked for so far, this many ms later. */
export function pass(ms: number): void {
  now += ms;
  const due = [...frames.values()];
  frames.clear();
  for (const frame of due) frame(now);
}

export const send = (type: string, fields: object = {}) => {
  const event = Object.assign(new Event(type, { cancelable: true }), fields);
  stage.dispatchEvent(event);
  return event;
};
export const pointer = (type: string, clientX: number, clientY: number, fields: object = {}) =>
  send(type, {
    isPrimary: true,
    button: 0,
    pointerId: 1,
    pointerType: 'mouse',
    clientX,
    clientY,
    ...fields,
  });

/** A new page holding one built scene, for the test to start an island on. */
export function openPage(): void {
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
}
