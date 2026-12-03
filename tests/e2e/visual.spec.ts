// G-VIS: every page in dist/, in light and dark, at 375 and 1280 px, matches its committed
// baseline within visual.pixelDiff (gates/thresholds.json). Baselines are made on Linux in CI
// (ADR-0009). Changing one needs the snapshot-update label and a reason (ADR-0007).

import { expect, test } from '@playwright/test';
import { browserCases, maxDiffRatio } from '../../gates/scripts/browser-gate.ts';

const maxDiffPixelRatio = maxDiffRatio('.');

// Firefox and WebKit refuse a screenshot taller than 32,767 px, and the 10,000-word mock post is
// taller than that at 375 px on CI's fonts. A page that tall is compared in consecutive slices,
// each with its own baseline (name-part1.png, …), so every pixel of it is still checked against
// the same limit (ADR-0053). Every shorter page keeps its one full-page baseline.
const MAX_HEIGHT = 32_767;
const SLICE = 16_000;

/** The baseline name of one slice: posts_x-light-375.png becomes posts_x-light-375-part2.png. */
const sliceName = (screenshot: string, part: number) =>
  screenshot.replace(/\.png$/, `-part${part}.png`);

test.describe('visual', () => {
  for (const check of browserCases('dist')) {
    test(check.title, async ({ page }) => {
      await page.setViewportSize({ width: check.width, height: 800 });
      await page.emulateMedia({ colorScheme: check.theme, reducedMotion: 'reduce' });
      await page.goto(check.address);
      const options = { fullPage: true, animations: 'disabled', maxDiffPixelRatio } as const;
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      if (height <= MAX_HEIGHT) {
        await expect(page).toHaveScreenshot(check.screenshot, options);
        return;
      }
      for (let top = 0, part = 1; top < height; top += SLICE, part += 1) {
        const clip = { x: 0, y: top, width: check.width, height: Math.min(SLICE, height - top) };
        await expect(page).toHaveScreenshot(sliceName(check.screenshot, part), {
          ...options,
          clip,
        });
      }
    });
  }
});
