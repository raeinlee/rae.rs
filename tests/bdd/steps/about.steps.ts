// Steps for features/site/about.feature (R-CNT-02). Expected copy comes from site.yml (§2.3,
// OD-5), and the expected log from the log entries the served build reads, parsed with the log's
// own schema. The order is worked out here, from the dates alone, not by the page's code.

import { readdirSync, readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import {
  collectionSource,
  contentRoot,
  EXTENSIONS,
  logSchema,
} from '../../../src/lib/content/collections.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Then, When } from './fixtures.ts';

const site = loadSite();
const ABOUT = '/about/';

/** The log entries of the served build, newest first. */
function expectedLog() {
  const env = process.env;
  const cwd = process.cwd();
  const folder = collectionSource('log', env, cwd) === 'mock' ? '_mock/log/' : 'log/';
  const dir = new URL(folder, contentRoot(env, cwd));
  const entries = readdirSync(dir)
    .filter((name) => EXTENSIONS.log.some((ext) => name.endsWith(`.${ext}`)))
    .map((name) => logSchema.parse(parse(readFileSync(new URL(name, dir), 'utf8'))));
  expect(entries.length).toBeGreaterThan(0);
  return entries
    .map((entry) => ({ ...entry, day: entry.date.toISOString().slice(0, 10) }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

When('I open the about page', async ({ visitor }) => {
  await visitor.open(ABOUT);
});

Then("the main heading is the about page's heading from the site copy", async ({ visitor }) => {
  const main = visitor.page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(site.about.heading);
});

Then('the main content shows the bio from the site copy', async ({ visitor }) => {
  await expect(visitor.page.getByRole('main')).toContainText(site.about.bio);
});

/** The log's list items, inside the section headed with the log heading. */
const logItems = ({ page }: { page: import('@playwright/test').Page }) =>
  page.getByRole('region', { name: site.about.logHeading }).getByRole('listitem');

Then('the log lists every log entry of the site, newest first', async ({ visitor }) => {
  const days = await logItems(visitor)
    .locator('time')
    .evaluateAll((all) => all.map((t) => t.getAttribute('datetime')));
  expect(days).toEqual(expectedLog().map((entry) => entry.day));
  const titles = expectedLog().map((entry) => entry.title);
  await expect(logItems(visitor)).toHaveCount(titles.length);
  for (const [i, title] of titles.entries()) {
    await expect(logItems(visitor).nth(i)).toContainText(title);
  }
});

Then(
  'each log entry shows its date, its kind as worded in the site copy, its title and its note',
  async ({ visitor }) => {
    const items = logItems(visitor);
    for (const [i, entry] of expectedLog().entries()) {
      const item = items.nth(i);
      await expect(item.locator('time')).toHaveText(entry.day);
      await expect(item).toContainText(site.about.kinds[entry.kind]);
      await expect(item).toContainText(entry.title);
      if (entry.note !== undefined) await expect(item).toContainText(entry.note);
    }
  },
);

Then('each log entry with an address links its title to that address', async ({ visitor }) => {
  const items = logItems(visitor);
  const log = expectedLog();
  expect(log.some((entry) => entry.url !== undefined)).toBe(true);
  for (const [i, entry] of log.entries()) {
    const links = items.nth(i).getByRole('link');
    if (entry.url === undefined) {
      await expect(links).toHaveCount(0);
    } else {
      await expect(links).toHaveCount(1);
      await expect(links).toHaveText(entry.title);
      await expect(links).toHaveAttribute('href', entry.url);
    }
  }
});
