// Steps for features/site/home.feature (R-CNT-02, R-CNT-11, R-NFR-04), on the served preview
// build. Expected copy comes from site.yml (§2.3); the expected lists come from the posts list and
// the work list as the site shows them, and from the entries the build read, never from the
// home page's own code. Zoom is the browser's: at 200% a 1280-pixel screen lays pages out 640
// CSS pixels wide (ADR-0056).

import { expect, type Locator, type Page } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';
import { publishedPosts } from './posts.steps.ts';
import { workEntries } from './work.steps.ts';

const site = loadSite();
const { home, homeSections, nav } = site;
/** The desktop projects' screen height, in pixels. */
const SCREEN_HEIGHT = 720;

const everyPage = () => [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];
const region = (page: Page, name: string) =>
  page.getByRole('main').getByRole('region', { name, exact: true });

/** Where each link inside `scope` goes, in page order. */
const hrefs = async (scope: Locator) =>
  Promise.all((await scope.getByRole('link').all()).map(async (a) => a.getAttribute('href')));

Then(
  'the main content shows the intro, the latest posts, the featured work and the contact links, in that order',
  async ({ visitor }) => {
    const page = visitor.page;
    const parts = [
      page.getByRole('main').getByText(home.intro, { exact: true }),
      region(page, homeSections.postsHeading),
      region(page, homeSections.workHeading),
      region(page, homeSections.contactHeading),
    ];
    for (const part of parts) await expect(part).toHaveCount(1);
    const handles = await Promise.all(parts.map((part) => part.elementHandle()));
    for (let i = 1; i < handles.length; i++) {
      const follows = await handles[i - 1]?.evaluate(
        (a, b) => b !== null && (a.compareDocumentPosition(b) & 4) !== 0,
        handles[i] ?? null,
      );
      expect(follows, `part ${i} does not follow part ${i - 1}`).toBe(true);
    }
  },
);

Then('each of those sections is headed from the site copy', async ({ visitor }) => {
  const { postsHeading, workHeading, contactHeading } = homeSections;
  for (const heading of [postsHeading, workHeading, contactHeading]) {
    const h2 = region(visitor.page, heading).getByRole('heading', { level: 2 });
    await expect(h2).toHaveText(heading);
  }
});

Then(
  'the contact section links every contact address from the site copy, named by its label',
  async ({ visitor }) => {
    const links = region(visitor.page, homeSections.contactHeading).getByRole('link');
    const { contactLinks } = homeSections;
    expect(contactLinks.length).toBeGreaterThan(0);
    await expect(links).toHaveCount(contactLinks.length);
    for (const [i, link] of contactLinks.entries()) {
      await expect(links.nth(i)).toHaveText(link.label);
      await expect(links.nth(i)).toHaveAttribute('href', link.url);
    }
  },
);

Then(
  'the latest posts are the first posts of the posts list, in the same order, at most {int}',
  async ({ visitor }, most: number) => {
    const latest = await hrefs(region(visitor.page, homeSections.postsHeading));
    const list = await hrefs((await visitor.open('/posts/', { reuse: true })).getByRole('main'));
    expect(list.length).toBe(publishedPosts().length);
    expect(latest).toEqual(list.slice(0, most));
  },
);

Then(
  'the featured work is the first featured entries of the work list, in the same order, at most {int}',
  async ({ visitor }, most: number) => {
    const shown = await hrefs(region(visitor.page, homeSections.workHeading));
    const featured = new Set(
      workEntries()
        .filter((entry) => entry.data.featured)
        .map((entry) => `/work/${entry.id}/`),
    );
    expect(featured.size).toBeGreaterThan(0);
    const list = await hrefs((await visitor.open('/work/', { reuse: true })).getByRole('main'));
    expect(shown).toEqual(list.filter((href) => featured.has(href ?? '')).slice(0, most));
  },
);

/** Per page: the navigation's links, in page order. */
const navigations = new Map<string, { href: string | null; name: string }[]>();

When(
  'I open every page of the site, and an address it does not serve, and note its navigation',
  async ({ visitor }) => {
    navigations.clear();
    for (const url of everyPage()) {
      const page = await visitor.open(url, { reuse: true });
      const links = await page.getByRole('navigation', { name: nav.label }).getByRole('link').all();
      navigations.set(
        url,
        await Promise.all(
          links.map(async (a) => ({
            href: await a.getAttribute('href'),
            name: ((await a.textContent()) ?? '').trim(),
          })),
        ),
      );
    }
  },
);

/** The sections that have content in the served build, in navigation order. */
const sectionsWithContent = () => [
  ...(publishedPosts().length > 0 ? (['posts'] as const) : []),
  ...(workEntries().length > 0 ? (['work'] as const) : []),
  'about' as const,
];

Then(
  "every page's navigation links posts, work and about, each only when it has content, in that order",
  () => {
    expect(navigations.size).toBeGreaterThan(1);
    const expected = sectionsWithContent().map((section) => `/${section}/`);
    const wrong = [...navigations].filter(
      ([, l]) => l.map((a) => a.href).join() !== expected.join(),
    );
    expect(wrong.map(([url, l]) => `${url}: ${l.map((a) => a.href).join()}`)).toEqual([]);
  },
);

Then('each navigation link is worded from the site copy', () => {
  expect(navigations.size).toBeGreaterThan(1);
  const expected = sectionsWithContent().map((section) => nav[section]);
  const wrong = [...navigations].filter(([, l]) => l.map((a) => a.name).join() !== expected.join());
  expect(wrong.map(([url, l]) => `${url}: ${l.map((a) => a.name).join()}`)).toEqual([]);
});

// --- 200% zoom (R-NFR-04) ---

let viewport = { width: 0, height: 0 };
/** How wide each page's content is at that zoom, by address. */
const zoomedWidths = new Map<string, number>();

Given(
  'a screen {int} pixels wide, zoomed to {int}%',
  ({ $testInfo: _info }, pixels: number, zoom: number) => {
    const scale = (length: number) => Math.floor((length * 100) / zoom);
    viewport = { width: scale(pixels), height: scale(SCREEN_HEIGHT) };
  },
);

When(
  'I open every page of the site, and an address it does not serve, at that zoom',
  async ({ visitor }) => {
    zoomedWidths.clear();
    for (const url of everyPage()) {
      const page = await visitor.open(url, { reuse: true });
      await page.setViewportSize(viewport);
      zoomedWidths.set(url, await page.evaluate(() => document.documentElement.scrollWidth));
    }
  },
);

Then('no page scrolls sideways', () => {
  expect(zoomedWidths.size).toBeGreaterThan(1);
  const wide = [...zoomedWidths].filter(([, w]) => w > viewport.width);
  expect(wide.map(([url, w]) => `${url}: ${w} px in ${viewport.width}`)).toEqual([]);
});
