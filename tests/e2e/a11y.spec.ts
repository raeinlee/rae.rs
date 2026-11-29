// G-A11Y (R-NFR-04): axe on every page in dist/, in light and dark, at 375 and 1280 px. The tests
// come from browserCases(), and each attaches axe's results, which the gate reads (ADR-0009).

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserCases } from '../../gates/scripts/browser-gate.ts';

test.describe('accessibility', () => {
  for (const check of browserCases('dist')) {
    test(check.title, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: check.width, height: 800 });
      await page.emulateMedia({ colorScheme: check.theme });
      await page.goto(check.address);
      const results = await new AxeBuilder({ page }).analyze();
      const { violations, toolOptions } = results;
      await testInfo.attach('axe-results', {
        body: JSON.stringify({ violations, toolOptions }),
        contentType: 'application/json',
      });
      expect(violations.map((v) => v.id)).toEqual([]);
    });
  }
});
