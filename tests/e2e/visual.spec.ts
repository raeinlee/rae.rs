// G-VIS: every page in dist/, in light and dark, at 375 and 1280 px, matches its committed
// baseline within visual.pixelDiff (gates/thresholds.json). Baselines are made on Linux in CI
// (ADR-0009). Changing one needs the snapshot-update label and a reason (ADR-0007).

import { expect, test } from '@playwright/test';
import { browserCases, maxDiffRatio } from '../../gates/scripts/browser-gate.ts';

const maxDiffPixelRatio = maxDiffRatio('.');

test.describe('visual', () => {
  for (const check of browserCases('dist')) {
    test(check.title, async ({ page }) => {
      await page.setViewportSize({ width: check.width, height: 800 });
      await page.emulateMedia({ colorScheme: check.theme, reducedMotion: 'reduce' });
      await page.goto(check.address);
      await expect(page).toHaveScreenshot(check.screenshot, {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio,
      });
    });
  }
});
