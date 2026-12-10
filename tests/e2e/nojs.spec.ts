// G-NOJS (R-CNT-09): with JavaScript off, every page in dist/ shows its main content. Each test is
// named by the route's address, so G-NOJS can check that every route ran in every browser. Each
// opens its address in the worker's page with JavaScript off (page-reuse.ts).

import { expect } from '@playwright/test';
import { pageRoutes } from '../../gates/scripts/routes.ts';
import { UNKNOWN_ADDRESS } from '../bdd/steps/fixtures.ts';
import { test } from './page-reuse.ts';

test.use({ javaScriptEnabled: false });

test.describe('main content without JavaScript', () => {
  for (const route of pageRoutes('dist')) {
    test(route.url, async ({ checkPages }) => {
      const page = await checkPages.open({ javaScriptEnabled: false });
      // The not-found page is what an unknown address gets.
      await page.goto(route.kind === 'not-found' ? UNKNOWN_ADDRESS : route.url);
      const main = page.getByRole('main');
      await expect(main).toBeVisible();
      // Visible text only: a script's source inside <main> doesn't count as content.
      await expect(main).toHaveText(/\S/, { useInnerText: true });
    });
  }
});
