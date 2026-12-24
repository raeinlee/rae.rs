// Steps for features/ascii/moving-torus.feature (R-ASC-04, R-ASC-05, R-ASC-07, R-ASC-09,
// ADR-0127). They use the mock home page the site was built with. What the page draws and when it
// asks for an animation frame is noted from before its first script runs. The control's name is
// read from site.yml (§2.3).

import { gzipSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';
import { limit, readThresholds } from '../../../gates/scripts/thresholds.ts';
import { renderFrame } from '../../../src/lib/ascii/engine.ts';
import type { Rotation } from '../../../src/lib/ascii/frame.ts';
import { FULL_GRID } from '../../../src/lib/ascii/grid.ts';
import { FIRST_ROTATION, turn } from '../../../src/lib/ascii/motion.ts';
import { torus } from '../../../src/lib/ascii/torus.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, type Visitor, When } from './fixtures.ts';
import { anyMove, type Box, look } from './layout-shift.ts';

/** What the open page has done, noted by the page itself. */
interface Noted {
  /** Animation frames asked for. */
  asked: number;
  /** When each drawing replaced the one before it, in ms. */
  drawn: number[];
}
type NotedWindow = typeof globalThis & { noted: Noted };

const STAGE = 'main figure .frame';

/** Opens the home page with its animation frames and drawings noted, and waits for the control. */
async function openHome(visitor: Visitor): Promise<Page> {
  const page = await visitor.open('/', {
    prepare: (context) =>
      context.addInitScript(() => {
        const noted: Noted = { asked: 0, drawn: [] };
        (globalThis as NotedWindow).noted = noted;
        const ask = globalThis.requestAnimationFrame.bind(globalThis);
        globalThis.requestAnimationFrame = (callback) => {
          noted.asked += 1;
          return ask(callback);
        };
        document.addEventListener('DOMContentLoaded', () => {
          const pre = document.querySelector('main figure pre');
          let before = pre?.textContent;
          if (!pre) return;
          new MutationObserver(() => {
            // Measuring a character adds and removes one, which draws nothing.
            if (pre.textContent === before) return;
            before = pre.textContent;
            noted.drawn.push(performance.now());
          }).observe(pre, { childList: true });
        });
      }),
  });
  await expect(page.locator(STAGE)).toHaveAttribute('tabindex', '0');
  return page;
}

const noted = (page: Page) => page.evaluate(() => (globalThis as NotedWindow).noted);
const drawing = (page: Page) => page.locator(`${STAGE} pre`).evaluate((pre) => pre.textContent);

const textOf = (rotation: Rotation, grid = FULL_GRID) =>
  renderFrame(torus, rotation, grid)
    .map((row) => row.map((cell) => cell.ch).join(''))
    .join('\n');

/** The page draws again within a few seconds, more than once. */
async function expectTurning(page: Page): Promise<void> {
  const { length } = (await noted(page)).drawn;
  await expect.poll(async () => (await noted(page)).drawn.length).toBeGreaterThan(length + 3);
}

// --- Watching ---

let boxes: { before: Box[]; after: Box[] };

Given('my device asks for reduced motion', ({ visitor }) => {
  visitor.reducedMotion = 'reduce';
});

When('I open the home page and watch the torus for 2 seconds', async ({ visitor }) => {
  const page = await openHome(visitor);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const before = (await look(page)).boxes;
  await page.waitForTimeout(2000);
  boxes = { before, after: (await look(page)).boxes };
});

When('I open the home page and watch the torus turn', async ({ visitor }) => {
  await expectTurning(await openHome(visitor));
});

Then('the torus kept turning, with at most 20 drawings a second', async ({ visitor }) => {
  const { drawn } = await noted(visitor.page);
  // A busy machine draws fewer. A twentieth of a second is the least time between two.
  expect(drawn.length).toBeGreaterThan(5);
  const [first, last] = [drawn[0] as number, drawn.at(-1) as number];
  expect((drawn.length - 1) / ((last - first) / 1000)).toBeLessThanOrEqual(20.5);
});

Then('nothing around the torus moved', () => {
  expect(boxes.after.length).toBe(boxes.before.length);
  expect(anyMove(boxes.before, boxes.after)).toEqual([]);
});

Then('the torus still shows the frame the page was built with', async ({ visitor }) => {
  expect(await drawing(visitor.page)).toBe(textOf(FIRST_ROTATION));
  expect((await noted(visitor.page)).drawn).toEqual([]);
});

Then('no animation frame was ever asked for', async ({ visitor }) => {
  expect((await noted(visitor.page)).asked).toBe(0);
});

// --- Pausing and going on ---

When('I scroll until the torus is off screen', async ({ visitor }) => {
  await visitor.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(visitor.page.locator(STAGE)).not.toBeInViewport();
});

When('I scroll back to the torus', ({ visitor }) => visitor.page.evaluate(() => scrollTo(0, 0)));

/** No engine lets a test hide a tab, so the page is told that it is, as a browser tells it. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

When('its tab is hidden', ({ visitor }) => setHidden(visitor.page, true));
When('its tab is shown again', ({ visitor }) => setHidden(visitor.page, false));

When('I turn reduced motion off', ({ visitor }) =>
  visitor.page.emulateMedia({ reducedMotion: 'no-preference' }),
);
When('I turn reduced motion on', ({ visitor }) =>
  visitor.page.emulateMedia({ reducedMotion: 'reduce' }),
);

Then('the torus stops and asks for no more animation frames', async ({ visitor }) => {
  const { page } = visitor;
  // A change the browser reports a moment later (scrolling, a setting) may let a frame through.
  let before = await noted(page);
  await expect(async () => {
    before = await noted(page);
    await page.waitForTimeout(300);
    expect(await noted(page)).toEqual(before);
  }).toPass();
  await page.waitForTimeout(500);
  expect(await noted(page)).toEqual(before);
});

Then('the torus turns again', ({ visitor }) => expectTurning(visitor.page));

When(/^I use (a click|Space|Enter) on the torus$/, async ({ visitor }, control: string) => {
  const stage = visitor.page.locator(STAGE);
  if (control === 'a click') await stage.click();
  else await stage.press(control);
});

// --- Turning it by hand ---

When(
  'I open the home page and move focus to the torus with the keyboard',
  async ({ visitor, browserName }) => {
    const page = await openHome(visitor);
    const stage = page.locator(STAGE);
    // Safari's Tab key skips links unless Option is held; the torus is reached either way.
    const key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press(key);
      if (await stage.evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error('Tab never reached the torus.');
  },
);

Then(
  "the torus shows that it has focus, and its name is the scene's description",
  async ({ visitor }) => {
    const stage = visitor.page.locator(STAGE);
    await expect(stage).toBeFocused();
    await expect(stage).not.toHaveCSS('outline-style', 'none');
    await expect(stage).toHaveAccessibleName(loadSite().home.torus?.description ?? '');
  },
);

Then(
  'each arrow key turns the torus its own way without scrolling the page',
  async ({ visitor }) => {
    const { page } = visitor;
    const top = await page.evaluate(() => scrollY);
    const press = async (key: string) => {
      for (let i = 0; i < 3; i += 1) await page.keyboard.press(key);
      return drawing(page);
    };
    const first = textOf(FIRST_ROTATION);
    const right = await press('ArrowRight');
    expect(await press('ArrowLeft')).toBe(first);
    const left = await press('ArrowLeft');
    expect(await press('ArrowRight')).toBe(first);
    const down = await press('ArrowDown');
    expect(await press('ArrowUp')).toBe(first);
    const up = await press('ArrowUp');
    expect(new Set([first, right, left, down, up]).size).toBe(5);
    expect(await page.evaluate(() => scrollY)).toBe(top);
  },
);

/** The middle of the torus on screen, and its width. */
async function middle(page: Page): Promise<{ x: number; y: number; width: number }> {
  const box = await page.locator(STAGE).boundingBox();
  if (!box) throw new Error('The torus is not on the page.');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
}

When('I open the home page and drag the torus with a mouse', async ({ visitor }) => {
  const page = await openHome(visitor);
  const { x, y } = await middle(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  // The first move only shows that this is a drag. The torus follows from there.
  await page.mouse.move(x + 10, y);
  await page.mouse.move(x + 70, y + 30);
  await page.mouse.up();
});

Then('the torus followed the drag', async ({ visitor }) => {
  const { width } = await middle(visitor.page);
  const followed = turn(FIRST_ROTATION, { across: 120 / width, down: 60 / width });
  expect(await drawing(visitor.page)).toBe(textOf(followed));
});

Then('the drag did not pause it', async ({ visitor }) => {
  await visitor.page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectTurning(visitor.page);
});

When('I open the home page and touch the torus', async ({ visitor }) => {
  await openHome(visitor);
});

/**
 * One finger that goes down in the middle of the torus and moves through these points. Only
 * Chromium can be sent real touches, so every engine gets the events a finger causes.
 */
async function swipe(page: Page, points: [number, number][]): Promise<void> {
  await page.locator(STAGE).evaluate((stage, path) => {
    const box = stage.getBoundingClientRect();
    const send = (type: string, [dx, dy]: [number, number]) =>
      stage.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          clientX: box.x + box.width / 2 + dx,
          clientY: box.y + box.height / 2 + dy,
        }),
      );
    send('pointerdown', [0, 0]);
    for (const point of path) send('pointermove', point);
    send('pointerup', path.at(-1) ?? [0, 0]);
  }, points);
}

Then(
  'a finger that moves sideways turns it only after it passes a threshold',
  async ({ visitor }) => {
    const { page } = visitor;
    await swipe(page, [
      [4, 0],
      [8, 1],
    ]);
    expect(await drawing(page)).toBe(textOf(FIRST_ROTATION));
    await swipe(page, [
      [12, 1],
      [60, 1],
    ]);
    const { width } = await middle(page);
    expect(await drawing(page)).toBe(textOf(turn(FIRST_ROTATION, { across: 96 / width, down: 0 })));
  },
);

Then('a finger that moves up or down never turns it', async ({ visitor }) => {
  const { page } = visitor;
  const before = await drawing(page);
  await swipe(page, [
    [2, 14],
    [60, 40],
    [90, 40],
  ]);
  await swipe(page, [
    [-3, -14],
    [-60, -60],
  ]);
  expect(await drawing(page)).toBe(before);
});

Then('the browser keeps vertical swipes and pinches for itself', async ({ visitor }) => {
  await expect(visitor.page.locator(STAGE)).toHaveCSS('touch-action', 'pan-y pinch-zoom');
});

// --- Fitting ---

interface Measured {
  text: string;
  columns: number;
  rows: number;
  /** One character on screen, from the drawing itself. */
  cell: { width: number; height: number };
  place: { width: number; height: number };
}

/** The drawing as it is on screen. */
const measure = (page: Page): Promise<Measured> =>
  page.locator(`${STAGE} pre`).evaluate((pre) => {
    const text = pre.textContent;
    const lines = text.split('\n');
    const columns = lines[0]?.length ?? 0;
    const range = document.createRange();
    range.selectNodeContents(pre);
    const place = pre.getBoundingClientRect();
    return {
      text,
      columns,
      rows: lines.length,
      cell: {
        width: range.getBoundingClientRect().width / columns,
        height: Number.parseFloat(getComputedStyle(pre).lineHeight),
      },
      place: { width: place.width, height: place.height },
    };
  });

/** What is wrong with the drawing: it spills out of its place, or its circles aren't round. */
function misfits({ text, columns, rows, cell, place }: Measured): string[] {
  const grid = { columns, rows, cellAspect: 0.6 };
  // The page drew for this grid and this shape of character, so a ring seen face on in the same
  // grid shows how round its circles are.
  const drawn = text === textOf(FIRST_ROTATION, grid) ? [] : ['not the first view on this grid'];
  const lines = textOf({ pitch: 0, yaw: 0 }, grid).split('\n');
  const tall = lines.filter((line) => line.trim() !== '').length * cell.height;
  const wide = Math.max(...lines.map((line) => line.trim().length)) * cell.width;
  return [
    ...drawn,
    ...(columns * cell.width > place.width + 1 ? ['wider than its place'] : []),
    ...(rows * cell.height > place.height + 1 ? ['taller than its place'] : []),
    // Within one character, plus the 3% of rounding fitGrid ignores.
    ...(Math.abs(wide - tall) > cell.height + 0.03 * wide ? [`${wide} by ${tall} px`] : []),
  ];
}

const fits = new Map<number, Measured>();

When('I open the home page on screens 320, 375 and 1280 pixels wide', async ({ visitor }) => {
  fits.clear();
  for (const width of [320, 375, 1280]) {
    visitor.width = width;
    const page = await openHome(visitor);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    fits.set(width, await measure(page));
  }
});

Then('the drawing fits its place on each, and a circle in it is as wide as it is tall', () => {
  expect(fits.size).toBe(3);
  for (const [width, measured] of fits) expect(misfits(measured), `${width} px`).toEqual([]);
});

When('the browser makes the characters larger and the window changes size', async ({ visitor }) => {
  // What a minimum font size in the browser's settings does.
  await visitor.page.addStyleTag({ content: `${STAGE} pre { font-size: 10px !important; }` });
  await visitor.page.setViewportSize({ width: 375, height: 720 });
});

Then(
  'the drawing uses fewer characters, fits its place, and its circles stay round',
  async ({ visitor }) => {
    await expect.poll(async () => (await measure(visitor.page)).columns).toBeLessThan(64);
    expect(misfits(await measure(visitor.page))).toEqual([]);
  },
);

Then('the space kept for the drawing has not changed', async ({ visitor }) => {
  const { place } = await measure(visitor.page);
  expect(place.width).toBeCloseTo(fits.get(375)?.place.width ?? 0, 0);
  expect(place.height).toBeCloseTo(fits.get(375)?.place.height ?? 0, 0);
});

// --- The script ---

When('I open the home page and look at its scripts', async ({ visitor }) => {
  await visitor.open('/');
});

Then('none of its scripts is written into the page', async ({ visitor }) => {
  const held = await visitor.scripts();
  expect(held.length).toBeGreaterThan(0);
  // A file's address, or a <script> naming one; never "inline", a handler or a javascript: link.
  expect(held.filter((script) => !/^(<script \/|https?:)/.test(script))).toEqual([]);
});

Then('all its scripts together are within the budget for the torus', async ({ visitor }) => {
  const loaded = visitor.loaded.filter((r) => r.request().resourceType() === 'script');
  expect(loaded.length).toBeGreaterThan(0);
  const bodies = await Promise.all(loaded.map((response) => response.body()));
  const kB = bodies.reduce((sum, body) => sum + gzipSync(body, { level: 9 }).length, 0) / 1000;
  expect(kB).toBeLessThanOrEqual(limit(readThresholds('.'), 'js.heroIsland').value);
});
