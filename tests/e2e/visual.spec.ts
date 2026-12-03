// G-VIS: every page in dist/, in light and dark, at 375 and 1280 px, matches its committed
// baseline within visual.pixelDiff (gates/thresholds.json). Baselines are made on Linux in CI
// (ADR-0009). Changing one needs the snapshot-update label and a reason (ADR-0007).

import { expect, test } from '@playwright/test';
import { browserCases, maxDiffRatio } from '../../gates/scripts/browser-gate.ts';

const maxDiffPixelRatio = maxDiffRatio('.');

// A full-page screenshot of a very tall page (the 10,000-word mock post at 375 px) takes Firefox
// and WebKit longer than Playwright's 5 s default to capture twice and compare (ADR-0053). The
// comparison itself is unchanged.
const SCREENSHOT_TIMEOUT = 30_000;

test.describe('visual', () => {
  for (const check of browserCases('dist')) {
    test(check.title, async ({ page }) => {
      test.setTimeout(2 * SCREENSHOT_TIMEOUT);
      await page.setViewportSize({ width: check.width, height: 800 });
      await page.emulateMedia({ colorScheme: check.theme, reducedMotion: 'reduce' });
      await page.goto(check.address);
      await expect(page).toHaveScreenshot(check.screenshot, {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio,
        timeout: SCREENSHOT_TIMEOUT,
      });
    });
  }
});
