// Steps for features/ascii/globe-and-field.feature (R-ASC-02, R-ASC-07, R-CRY-16, ADR-0128). The
// mock site has no captions for these scenes, so the pages come from two builds of the sample
// site, one with captions and one without, each made once for all the scenarios here.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { parse, stringify } from 'yaml';
import { removeCopies } from '../../../gates/scripts/repro.ts';
import { limit, readThresholds } from '../../../gates/scripts/thresholds.ts';
import { landBitmask } from '../../../scripts/globe-bitmask.ts';
import { renderFrame } from '../../../src/lib/ascii/engine.ts';
import type { Frame, Rotation } from '../../../src/lib/ascii/frame.ts';
import { FIRST_VIEW, turnGlobe } from '../../../src/lib/ascii/globe-motion.ts';
import { FULL_GRID } from '../../../src/lib/ascii/grid.ts';
import { field } from '../../../src/lib/ascii/scenes/field.ts';
import { globe } from '../../../src/lib/ascii/scenes/globe.ts';
import { SITE_FILE } from '../../../src/lib/content/site.ts';
import { Given, Then, test, type Visitor, When } from './fixtures.ts';
import { anyMove, look } from './layout-shift.ts';
import { finishedBuild, runBuild, state, useSampleSite } from './site-build.ts';

const COPY = {
  about: { caption: 'Sample · a sphere, 120 × 60', description: 'A sample globe in characters.' },
  'not-found': { caption: 'Sample · k·G over 𝔽₅₃', description: 'A sample field of 54 points.' },
};
type Name = keyof typeof COPY;
const ADDRESS: Record<Name, string> = { about: '/about/', 'not-found': '/404.html' };
const STAGE = 'main figure .frame';

const textOf = (frame: Frame) => frame.map((row) => row.map((c) => c.ch).join('')).join('\n');
const land = globe(landBitmask());
const globeAt = (view: Rotation) => textOf(renderFrame(land, view, FULL_GRID));
const fieldAt = (k: number) => textOf(renderFrame(field, k, FULL_GRID));

// --- The two builds ---

const built = new Map<boolean, string>();

/** A production build of the sample site, kept until the last scenario has run. */
function sampleBuild(captioned: boolean): string {
  const made = built.get(captioned);
  if (made) return join(made, 'dist');
  const file = join(useSampleSite(), SITE_FILE);
  if (captioned) {
    const site = parse(readFileSync(file, 'utf8'));
    site.about.globe = COPY.about;
    site.notFound.field = COPY['not-found'];
    writeFileSync(file, stringify(site));
  }
  runBuild(true);
  const { status, output } = finishedBuild();
  expect(status, output).toBe(0);
  const copy = state.copy as string;
  // Taken from the shared state, so the end of this scenario doesn't remove it.
  state.copy = undefined;
  built.set(captioned, copy);
  return join(copy, 'dist');
}

createBdd(test).AfterWorker(() => removeCopies([...built.values()]));

Given('a sample site with captions for the globe and the field', ({ visitor }) => {
  visitor.servedFrom = sampleBuild(true);
});

// --- Opening a page, with what it does noted ---

interface Noted {
  /** Animation frames asked for. */
  asked: number;
  /** Each drawing that replaced another one: when, in ms, and its characters. */
  drawn: { at: number; text: string }[];
}
type NotedWindow = typeof globalThis & { noted: Noted };

async function openPage(visitor: Visitor, name: Name, quickly = false): Promise<Page> {
  visitor.touch = true;
  const page = await visitor.open(ADDRESS[name], {
    prepare: async (context) => {
      if (quickly) await context.clock.install();
      await context.addInitScript(() => {
        const noted: Noted = { asked: 0, drawn: [] };
        (globalThis as NotedWindow).noted = noted;
        const ask = globalThis.requestAnimationFrame.bind(globalThis);
        globalThis.requestAnimationFrame = (callback) => {
          noted.asked += 1;
          return ask(callback);
        };
        const replace = Element.prototype.replaceChildren;
        Element.prototype.replaceChildren = function (...nodes) {
          const before = this.textContent;
          replace.apply(this, nodes);
          const text = this.textContent ?? '';
          if (text !== before) noted.drawn.push({ at: performance.now(), text });
        };
      });
    },
  });
  await expect(page.locator(STAGE)).toHaveAttribute('tabindex', '0');
  // The coastlines have arrived, so whatever is drawn next can be drawn.
  await page.waitForLoadState('networkidle');
  return page;
}

const noted = (page: Page) => page.evaluate(() => (globalThis as NotedWindow).noted);
const drawing = (page: Page) => page.locator(`${STAGE} pre`).evaluate((pre) => pre.textContent);

When(/^I open its (about|not-found) page$/, async ({ visitor }, name: Name) => {
  await openPage(visitor, name);
});

// --- Without JavaScript, and without captions ---

When('I open its about page and its not-found page', async ({ visitor }) => {
  await visitor.open(ADDRESS.about);
});

const FIRST = { about: globeAt(FIRST_VIEW), 'not-found': fieldAt(1) };
const BOTH: Name[] = ['about', 'not-found'];

Then(
  "each shows its scene's first frame, with its caption and its hidden description",
  async ({ visitor }) => {
    for (const name of BOTH) {
      const page = await visitor.open(ADDRESS[name]);
      const figure = page.locator('main figure');
      await expect(figure.locator('pre')).toBeVisible();
      expect(await drawing(page)).toBe(FIRST[name]);
      await expect(figure.locator('pre')).toHaveAttribute('aria-hidden', 'true');
      await expect(figure.locator('figcaption')).toHaveText(COPY[name].caption);
      await expect(figure.locator('figcaption')).toBeVisible();
      await expect(figure.locator('.description')).toHaveText(COPY[name].description);
    }
  },
);

Then(
  'each drawing keeps its shape and fits on screens 320, 375 and 1280 pixels wide',
  async ({ visitor }) => {
    for (const name of BOTH) {
      const page = await visitor.open(ADDRESS[name]);
      for (const width of [320, 375, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const pre = page.locator(`${STAGE} pre`);
        const { shape, fits } = await pre.evaluate((el) => ({
          shape: el.clientWidth / el.clientHeight,
          fits:
            el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1 &&
            document.documentElement.scrollWidth <= innerWidth,
        }));
        expect(shape, `${name}, ${width} px`).toBeCloseTo(1.2, 1);
        expect(fits, `${name}, ${width} px`).toBe(true);
      }
    }
  },
);

When(
  'I open the pages of a site with no captions for the globe and the field',
  async ({ visitor }) => {
    visitor.servedFrom = sampleBuild(false);
    await visitor.open(ADDRESS.about);
  },
);

Then('neither page has a scene or a script', async ({ visitor }) => {
  for (const name of BOTH) {
    const page = await visitor.open(ADDRESS[name]);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('main figure, main pre')).toHaveCount(0);
    expect(await visitor.scripts()).toEqual([]);
  }
});

// --- Moving and resting ---

async function expectTurning(page: Page): Promise<void> {
  const { length } = (await noted(page)).drawn;
  await expect.poll(async () => (await noted(page)).drawn.length).toBeGreaterThan(length + 3);
}

Then(
  'the globe turns, with at most 20 drawings a second, and nothing around it moves',
  async ({ visitor }) => {
    const { page } = visitor;
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const before = (await look(page)).boxes;
    await page.waitForTimeout(1500);
    expect(anyMove(before, (await look(page)).boxes)).toEqual([]);
    const { drawn } = await noted(page);
    expect(drawn.length).toBeGreaterThan(5);
    const seconds = ((drawn.at(-1)?.at ?? 0) - (drawn[0]?.at ?? 0)) / 1000;
    expect((drawn.length - 1) / seconds).toBeLessThanOrEqual(20.5);
  },
);

Then('the globe turns again', ({ visitor }) => expectTurning(visitor.page));

Then('the scene stops and asks for no more animation frames', async ({ visitor }) => {
  const { page } = visitor;
  // A change the browser reports a moment later, such as scrolling, may let a frame through.
  // One point of the walk stays 800 ms, so a walk that went on would show.
  await expect(async () => {
    const before = await noted(page);
    await page.waitForTimeout(1000);
    expect(await noted(page)).toEqual(before);
  }).toPass();
});

When('I click the globe', ({ visitor }) => visitor.page.locator(STAGE).click());

When('I scroll the scene off screen', async ({ visitor }) => {
  const { page } = visitor;
  // The sample log is short, so only a very low window leaves room to scroll past the globe.
  await page.setViewportSize({ width: 375, height: 150 });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator(STAGE)).not.toBeInViewport();
});

Then(
  /^the (globe|field) stays still and never asks for an animation frame$/,
  async ({ visitor }, scene: string) => {
    const { page } = visitor;
    await page.waitForTimeout(1000);
    expect(await noted(page)).toEqual({ asked: 0, drawn: [] });
    expect(await drawing(page)).toBe(FIRST[scene === 'globe' ? 'about' : 'not-found']);
  },
);

// --- Turning the globe by hand ---

/** The view the last step left the globe at. */
let view: Rotation;

Then(
  'dragging the globe sideways with a mouse keeps the ground under the pointer',
  async ({ visitor }) => {
    const { page } = visitor;
    const box = await page.locator(STAGE).boundingBox();
    if (!box) throw new Error('The globe is not on the page.');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    // The first move only shows that this is a drag. The globe follows from there.
    await page.mouse.move(x + 10, y);
    await page.mouse.move(x + 60, y);
    await page.mouse.up();
    view = turnGlobe(FIRST_VIEW, { across: 100 / box.width, down: 0 });
    expect(await drawing(page)).toBe(globeAt(view));
    // Dragged right, the ground at the center came from the west.
    expect(view.yaw).toBeLessThan(FIRST_VIEW.yaw);
    expect(view.pitch).toBe(FIRST_VIEW.pitch);
  },
);

Then(
  'each arrow key turns the globe its own way without scrolling the page',
  async ({ visitor }) => {
    const { page } = visitor;
    await page.locator(STAGE).focus();
    const top = await page.evaluate(() => scrollY);
    const seen = new Set([await drawing(page)]);
    for (const key of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown']) {
      for (let i = 0; i < 3; i += 1) await page.keyboard.press(key);
      seen.add(await drawing(page));
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(await page.evaluate(() => scrollY)).toBe(top);
  },
);

Then('a finger that moves up or down never turns the globe', async ({ visitor }) => {
  const { page } = visitor;
  const before = await drawing(page);
  // Only Chromium can be sent real swipes, so every engine gets the events a finger causes.
  await page.locator(STAGE).evaluate((stage) => {
    const send = (type: string, clientX: number, clientY: number) =>
      stage.dispatchEvent(
        new PointerEvent(type, { pointerType: 'touch', isPrimary: true, clientX, clientY }),
      );
    send('pointerdown', 100, 100);
    send('pointermove', 102, 116);
    send('pointermove', 160, 160);
    send('pointerup', 160, 160);
  });
  expect(await drawing(page)).toBe(before);
  await expect(page.locator(STAGE)).toHaveCSS('touch-action', 'pan-y pinch-zoom');
});

Then("the globe's name is its description", ({ visitor }) =>
  expect(visitor.page.locator(STAGE)).toHaveAccessibleName(COPY.about.description),
);

// --- The walk ---

When('I open its not-found page and let the whole walk pass quickly', async ({ visitor }) => {
  const page = await openPage(visitor, 'not-found', true);
  // The walk starts when the browser reports the drawing on screen.
  await expect.poll(async () => (await noted(page)).asked).toBeGreaterThan(0);
  await page.clock.runFor(60_000);
});

Then(
  'the marked point visited all 54 points in order and rested at infinity',
  async ({ visitor }) => {
    const { drawn } = await noted(visitor.page);
    // The first point is the one the page was built with.
    const visited = [fieldAt(1), ...drawn.map(({ text }) => text)];
    expect(visited).toEqual(Array.from({ length: 54 }, (_, i) => fieldAt(i + 1)));
    await expect(visitor.page.locator(`${STAGE} .accent`)).toHaveText('O');
  },
);

Then('it never changed more than 3 times a second', async ({ visitor }) => {
  const { value } = limit(readThresholds('.'), 'ascii.flashesPerSecond');
  const { drawn } = await noted(visitor.page);
  const waits = drawn.slice(1).map(({ at }, i) => at - (drawn[i]?.at ?? 0));
  expect(Math.min(...waits)).toBeGreaterThanOrEqual(1000 / value);
});

Then('only the marked point has the accent color', async ({ visitor }) => {
  const colors = await visitor.page.locator(`${STAGE} pre`).evaluate((pre) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return [...pre.children]
      .filter((el) => getComputedStyle(el).color === accent)
      .map((el) => el.textContent);
  });
  expect(colors).toEqual(['O']);
});

/** The step on show before the visitor's own. */
let shown: number;

When(/^I use (a click|a tap|Space|Enter) on the field$/, async ({ visitor }, control: string) => {
  const { page } = visitor;
  const stage = page.locator(STAGE);
  const steps = [...Array(54).keys()].map((i) => fieldAt(i + 1));
  // Just after a step the walk made by itself, so it can't make another before the visitor's.
  if (visitor.reducedMotion !== 'reduce') {
    const { length } = (await noted(page)).drawn;
    await expect
      .poll(async () => (await noted(page)).drawn.length, { intervals: [20] })
      .toBeGreaterThan(length);
  }
  shown = steps.indexOf((await drawing(page)) ?? '') + 1;
  if (control === 'a click') await stage.click();
  else if (control === 'a tap') await stage.tap();
  else await stage.press(control);
});

Then('the marked point moved one step forward', async ({ visitor }) => {
  expect(shown).toBeGreaterThan(0);
  expect(await drawing(visitor.page)).toBe(fieldAt(shown + 1));
});

// --- The scripts ---

const weights = new Map<Name, { held: string[]; kB: number }>();
const kB = (body: Buffer) => gzipSync(body, { level: 9 }).length / 1000;

When('I weigh the scripts of its about page and its not-found page', async ({ visitor }) => {
  for (const name of BOTH) {
    await openPage(visitor, name);
    // A preload and the request that uses it can both be reported; each file counts once.
    const files = new Map<string, Buffer>();
    for (const response of visitor.loaded) {
      const url = response.url();
      if (/\.js$|bitmask/.test(url) && !files.has(url)) files.set(url, await response.body());
    }
    expect([...files.keys()].some((url) => url.includes('bitmask'))).toBe(name === 'about');
    const total = [...files.values()].reduce((sum, body) => sum + kB(body), 0);
    weights.set(name, { held: await visitor.scripts(), kB: total });
  }
});

Then('none of them is written into a page', () => {
  for (const { held } of weights.values()) {
    expect(held.length).toBeGreaterThan(0);
    expect(held.filter((script) => !/^(<script \/|https?:)/.test(script))).toEqual([]);
  }
});

const expectWithin = (name: Name, id: string) =>
  expect(weights.get(name)?.kB).toBeLessThanOrEqual(limit(readThresholds('.'), id).value);

Then("the about page's scripts and its coastlines together are within its budget", () =>
  expectWithin('about', 'js.about'),
);
Then("the not-found page's scripts are within its budget", () =>
  expectWithin('not-found', 'js.notFound'),
);
