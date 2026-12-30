// Steps for features/site/baseline.feature and missing-document.feature. Expected copy comes from site.yml (§2.3, OD-5).

import { expect } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

const site = loadSite();

/** The viewport settings of each page opened by "I open every page of the site". */
const viewports = new Map<string, string[]>();

Given('JavaScript is turned off', ({ visitor }) => {
  visitor.javaScript = false;
});

When('I open the home page', async ({ visitor }) => {
  await visitor.open('/');
});

When('I request an address that does not exist', async ({ visitor }) => {
  await visitor.open(UNKNOWN_ADDRESS);
});

When('I open {string}, a document that does not exist', async ({ visitor }, address: string) => {
  await visitor.open(address);
});

When('I open every page of the site', async ({ visitor }) => {
  viewports.clear();
  for (const route of pageRoutes('dist')) {
    const page = await visitor.open(route.url, { reuse: true });
    const metas = page.locator('meta[name="viewport"]');
    viewports.set(
      route.url,
      await metas.evaluateAll((all) => all.map((m) => m.getAttribute('content') ?? '')),
    );
  }
});

Then('the main content shows the home page heading', async ({ visitor }) => {
  const main = visitor.page.getByRole('main');
  await expect(main).toBeVisible();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(site.home.heading);
});

Then('the main content shows the not-found heading', async ({ visitor }) => {
  const main = visitor.page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(site.notFound.heading);
});

Then('the response status is {int}', ({ visitor }, status: number) => {
  expect(visitor.response.status()).toBe(status);
});

/** What in a viewport setting stops zooming: user-scalable=no or 0, or a maximum scale below 2. */
function zoomBlockers(content: string): string[] {
  const settings = new Map(
    content.split(/[,;]/).map((part) => {
      const [key = '', value = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      return [key, value] as const;
    }),
  );
  const blockers: string[] = [];
  if (['no', '0'].includes(settings.get('user-scalable') ?? '')) blockers.push('user-scalable');
  const maximum = settings.get('maximum-scale');
  if (maximum !== undefined && !(Number(maximum) >= 2)) blockers.push('maximum-scale');
  return blockers;
}

Then('no page stops the visitor from zooming', () => {
  expect(viewports.size).toBeGreaterThan(0);
  const blocked = [...viewports].flatMap(([url, contents]) =>
    contents.flatMap((content) => zoomBlockers(content).map((b) => `${url}: ${b} in "${content}"`)),
  );
  expect(blocked).toEqual([]);
});
