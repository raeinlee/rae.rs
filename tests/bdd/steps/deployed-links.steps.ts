// Steps for features/site/deployed-links.feature (R-CNT-05, R-NFR-05; QA M1 F1): follows the links
// the site publishes about itself, as a crawler or a feed reader would. Against a deployed site
// (SITE_URL, ADR-0026) each link is requested exactly as published. The local copy of the host
// stands in for the site's address (SITE_ADDRESS), so there a link on that address is requested
// by its path, and the gate never depends on the network.

import { type APIResponse, expect, type Page } from '@playwright/test';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import { Then, When } from './fixtures.ts';

/** A link the site published, where it was found, and what following it answered. */
interface Followed {
  link: string;
  from: string;
  status: number;
  /** For an HTML page, the canonical address it names ('' when none). */
  canonical?: string;
}

/** The links an answer names, as the browser parses it. */
interface Named {
  /** An HTML page's canonical address ('' when it names none); undefined for any other answer. */
  canonical?: string;
  /** A sitemap's `<loc>`s, or an RSS feed's `<link>`s. */
  links: string[];
}

const isHtml = (response: APIResponse) =>
  (response.headers()['content-type'] ?? '').includes('text/html');

async function parse(page: Page, response: APIResponse): Promise<Named> {
  const text = await response.text();
  if (isHtml(response)) {
    const canonical = await page.evaluate(
      (text) =>
        new DOMParser()
          .parseFromString(text, 'text/html')
          .querySelector('link[rel="canonical"]')
          ?.getAttribute('href') ?? '',
      text,
    );
    return { canonical, links: [] };
  }
  const links = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const name = doc.documentElement.localName === 'rss' ? 'link' : 'loc';
    return [...doc.getElementsByTagNameNS('*', name)].map((e) => (e.textContent ?? '').trim());
  }, text);
  return { links };
}

/** The links a crawler and a feed reader start from: robots.txt's sitemaps and the feed's links. */
async function startingLinks(page: Page): Promise<{ link: string; from: string }[]> {
  const robots = await page.request.get('/robots.txt');
  expect(robots.status(), '/robots.txt').toBe(200);
  const sitemaps = (await robots.text())
    .split(/\r?\n/)
    .map((line) => /^\s*sitemap\s*:\s*(\S+)/i.exec(line)?.[1])
    .filter((link): link is string => link !== undefined);
  expect(sitemaps.length, 'robots.txt names no sitemap').toBeGreaterThan(0);
  const start = sitemaps.map((link) => ({ link, from: '/robots.txt' }));
  const feeds = await page
    .locator('head link[rel="alternate"][type="application/rss+xml"]')
    .evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href));
  expect(feeds.length, 'the home page names no feed').toBeGreaterThan(0);
  for (const feed of feeds) {
    const response = await page.request.get(feed);
    expect(response.status(), feed).toBe(200);
    start.push(...(await parse(page, response)).links.map((link) => ({ link, from: feed })));
  }
  return start;
}

/** Requests one link, records what it answered, and returns the links its answer names. */
async function follow(page: Page, url: string, entry: Followed): Promise<string[]> {
  const response = await page.request.get(url, { maxRedirects: 0 });
  entry.status = response.status();
  if (entry.status !== 200) return [];
  const named = await parse(page, response);
  if (named.canonical !== undefined) entry.canonical = named.canonical;
  return [named.canonical ?? '', ...named.links].filter(Boolean);
}

let servedAt = '';
let followed: Followed[] = [];

When(
  "I follow the links the site publishes about itself: robots.txt, the sitemaps, the feed and each page's canonical address",
  async ({ visitor, baseURL }) => {
    const deployed = Boolean(process.env.SITE_URL);
    servedAt = deployed ? new URL('/', baseURL).href : SITE_ADDRESS;
    // Where a link is requested: as published on a deployed site; locally, by its path when it
    // is on the address the local copy stands in for, and not at all otherwise.
    const target = (link: string) =>
      deployed ? link : link.startsWith(servedAt) ? `/${link.slice(servedAt.length)}` : undefined;

    const page = await visitor.open('/');
    const queue = await startingLinks(page);
    const seen = new Set(queue.map(({ link }) => link));
    followed = [];
    for (let next = queue.shift(); next; next = queue.shift()) {
      const entry: Followed = { ...next, status: 0 };
      followed.push(entry);
      const url = target(next.link);
      const named = url === undefined ? [] : await follow(page, url, entry);
      for (const link of named.filter((l) => !seen.has(l))) {
        seen.add(link);
        queue.push({ link, from: next.link });
      }
    }
  },
);

Then(
  'each link answers, and each page it leads to names that same link as its canonical address',
  () => {
    const problems = followed.flatMap(({ link, from, status, canonical }) => [
      ...(status === 200 ? [] : [`${link} (from ${from}) answered ${status || 'nothing'}`]),
      ...(canonical === undefined || canonical === link
        ? []
        : [`${link} (from ${from}) names ${canonical || 'no address'} as canonical`]),
    ]);
    expect(problems).toEqual([]);
    expect(followed.filter((f) => f.canonical !== undefined).length).toBeGreaterThan(1);
  },
);

Then('every link is at the address the site is served at', () => {
  expect(followed.length).toBeGreaterThan(0);
  const elsewhere = followed
    .filter(({ link }) => !link.startsWith(servedAt))
    .map(({ link, from }) => `${link} (from ${from}) is not at ${servedAt}`);
  expect(elsewhere).toEqual([]);
});
