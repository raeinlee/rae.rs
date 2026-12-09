// Steps for features/site/no-js.feature (R-CNT-09). The pages come from dist/ (the routes helper),
// so a new route is covered as soon as it is built; the navigation's name comes from site.yml
// (§2.3). G-NOJS checks on its own that every page's main content has text; these steps add the
// main heading and the navigation, followed as plain links.

import { expect } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

const { nav } = loadSite();

interface Seen {
  visibleMain: boolean;
  headings: string[];
  text: string;
  links: string[];
}

/** What each page showed with JavaScript off, by address. */
const seen = new Map<string, Seen>();
const pageAddresses = () => pageRoutes('dist').map((route) => route.url);

When(
  'I open each page in the built site, and an address it does not serve',
  async ({ visitor }) => {
    seen.clear();
    for (const url of [...pageAddresses(), UNKNOWN_ADDRESS]) {
      const page = await visitor.open(url, { reuse: true });
      const main = page.getByRole('main');
      seen.set(url, {
        visibleMain: (await main.count()) === 1 && (await main.isVisible()),
        headings: await main
          .getByRole('heading', { level: 1 })
          .filter({ visible: true })
          .allInnerTexts(),
        text: (await main.count()) === 1 ? (await main.allInnerTexts()).join('\n') : '',
        links: await page
          .getByRole('navigation', { name: nav.label })
          .getByRole('link')
          .evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? '')),
      });
    }
    expect(seen.size).toBeGreaterThan(2);
  },
);

Then('each shows its main content, under exactly one visible main heading', () => {
  const wrong = [...seen].flatMap(([url, s]) => {
    const heading = s.headings[0]?.trim() ?? '';
    const below = s.text.replace(heading, '').trim();
    if (!s.visibleMain) return [`${url}: no visible main content`];
    if (s.headings.length !== 1 || heading === '') return [`${url}: ${s.headings.length} headings`];
    return below === '' ? [`${url}: nothing under its heading`] : [];
  });
  expect(wrong).toEqual([]);
});

Then('each navigation link has an address that is a page of the site', () => {
  const pages = new Set(pageAddresses());
  const wrong = [...seen].flatMap(([url, s]) => [
    ...(s.links.length === 0 ? [`${url}: no navigation link`] : []),
    ...s.links.filter((href) => !pages.has(href)).map((href) => `${url}: ${href}`),
  ]);
  expect(wrong).toEqual([]);
});

Then(
  'following each navigation link from every page opens that page with its main content',
  async ({ visitor, $testInfo }) => {
    const visits = [...seen].flatMap(([url, s]) => s.links.map((href, i) => ({ url, href, i })));
    expect(visits.length).toBeGreaterThan(0);
    $testInfo.setTimeout(30_000 + visits.length * 2_000);
    const wrong: string[] = [];
    for (const { url, href, i } of visits) {
      const page = await visitor.open(url, { reuse: true });
      const link = page.getByRole('navigation', { name: nav.label }).getByRole('link').nth(i);
      const [arrived] = await Promise.all([page.waitForEvent('load'), link.click()]);
      const heading = arrived.getByRole('main').getByRole('heading', { level: 1 });
      const at = new URL(arrived.url()).pathname;
      if (at !== href || !(await heading.isVisible())) wrong.push(`${url} → ${href}: at ${at}`);
    }
    expect(wrong).toEqual([]);
  },
);
