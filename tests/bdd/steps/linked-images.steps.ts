// Steps for features/content/linked-images.feature (whitepaper §4.8, R-NFR-01, ADR-0105). The mock
// post under tests/fixtures/linked-images/ is added to the mock tree of a clean copy, which is
// built for preview (site-build.ts), so no page the visual baselines cover changes (ADR-0112). Its
// images are the same-origin placeholder: requests for it are held until the step lets them
// through, and nothing reaches another host. No copy is asserted (§2.3).

import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type Route } from '@playwright/test';
import { MOCK_TREE } from '../../../src/lib/content/collections.ts';
import { PLACEHOLDER_PATH } from '../../../src/lib/images/hosts.ts';
import { IMAGE_BOX } from '../../../src/lib/markdown/images.ts';
import { Given, Then, When } from './fixtures.ts';
import { anyMove, type Box, look, sameStructure, TOLERANCE_PX } from './layout-shift.ts';
import { copyDir, finishedBuild, runBuild } from './site-build.ts';

const FIXTURE = 'tests/fixtures/linked-images/posts/linked-images.md';
const POST = '/posts/linked-images/';
const WAIT_MS = 10_000;

interface ImageBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The image's own width over its height, 0 until it has arrived. */
  natural: number;
}

interface Moment {
  boxes: Box[];
  images: ImageBox[];
}

const seen: { held: Route[]; release: boolean; before?: Moment; after?: Moment } = {
  held: [],
  release: false,
};

/** Lets the browser lay out and paint what it has, twice over. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Every image box on the page, in document coordinates, with its image's own shape. */
const imageBoxes = (page: Page) =>
  page.locator(`.${IMAGE_BOX}`).evaluateAll((boxes) =>
    boxes.map((el) => {
      const box = el.getBoundingClientRect();
      const img = el.querySelector('img');
      const natural = img && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0;
      return {
        x: box.left + scrollX,
        y: box.top + scrollY,
        width: box.width,
        height: box.height,
        natural,
      };
    }),
  );

const moment = async (page: Page): Promise<Moment> => {
  await settle(page);
  return { boxes: (await look(page)).boxes, images: await imageBoxes(page) };
};

Given('a site built from mock content with a post that shows linked images', ({ visitor }) => {
  cpSync(FIXTURE, join(copyDir(), MOCK_TREE, 'posts', 'linked-images.md'));
  runBuild(false);
  const build = finishedBuild();
  expect(build.status, build.output).toBe(0);
  visitor.servedFrom = join(copyDir(), 'dist');
});

When('a visitor opens that post while its images are still on their way', async ({ visitor }) => {
  seen.held = [];
  seen.release = false;
  const page = await visitor.open(POST, {
    waitUntil: 'domcontentloaded',
    prepare: (context) =>
      context.route(`**${PLACEHOLDER_PATH}`, (route) => {
        if (seen.release) return route.fallback();
        seen.held.push(route);
        return Promise.resolve();
      }),
  });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Lazy images are requested only near the viewport: bring each box there.
  for (const box of await page.locator(`.${IMAGE_BOX}`).all()) await box.scrollIntoViewIfNeeded();
  await expect.poll(() => seen.held.length, { timeout: WAIT_MS }).toBeGreaterThan(0);
  seen.before = await moment(page);
});

When('the images arrive', async ({ visitor }) => {
  const { page } = visitor;
  seen.release = true;
  await Promise.all(seen.held.map((route) => route.fallback()));
  for (const box of await page.locator(`.${IMAGE_BOX}`).all()) await box.scrollIntoViewIfNeeded();
  await expect
    .poll(
      () =>
        page
          .locator(`.${IMAGE_BOX} img`)
          .evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
      { timeout: WAIT_MS },
    )
    .toBe(true);
  seen.after = await moment(page);
});

const moments = () => {
  if (!seen.before || !seen.after) throw new Error('The post was not watched while it loaded.');
  return { before: seen.before, after: seen.after };
};

Then("each image's box has the size and place it had before the images arrived", () => {
  const { before, after } = moments();
  expect(before.images.length).toBeGreaterThan(1);
  expect(after.images).toHaveLength(before.images.length);
  // Before, no image had arrived; after, each has, with a shape other than its box's.
  expect(before.images.every((image) => image.natural === 0)).toBe(true);
  before.images.forEach((was, i) => {
    const now = after.images[i] as ImageBox;
    expect(now.natural).toBeGreaterThan(0);
    expect(now.width / now.height).toBeCloseTo(16 / 9, 1);
    expect(Math.abs(now.natural - 16 / 9)).toBeGreaterThan(0.1);
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(now[key] - was[key]), `image ${i + 1}: ${key}`).toBeLessThanOrEqual(
        TOLERANCE_PX,
      );
    }
  });
});

Then('nothing else on the page moved', () => {
  const { before, after } = moments();
  expect(sameStructure(before.boxes, after.boxes)).toEqual([]);
  expect(anyMove(before.boxes, after.boxes)).toEqual([]);
});
