// Steps for features/site/feeds.feature (R-CNT-02, R-CNT-05, R-NFR-05; ADR-0062), on the served
// build. The browser parses the feed and the sitemaps as XML, as a feed reader or a crawler
// would. Expected posts come from the post files and the posts list as the site shows it,
// expected pages from dist/, and the feed's name and description from site.yml (§2.3).

import { expect, type Page } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { isoDay } from '../../../src/lib/content/dates.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { SITE_ADDRESS, SITEMAP } from '../../../src/lib/page/feeds.ts';
import { Then, When } from './fixtures.ts';
import { publishedPosts } from './posts.steps.ts';

const CONTENT_NS = 'http://purl.org/rss/1.0/modules/content/';
const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const onSite = (path: string) => new URL(path, SITE_ADDRESS).href;
/** The path of a full address on the site, or undefined when it is elsewhere. */
const pathOf = (url: string) =>
  url.startsWith(SITE_ADDRESS) ? `/${url.slice(SITE_ADDRESS.length)}` : undefined;

/** The text the served site answers `path` with, requested from an open page of the site. */
async function fetchText(page: Page, path: string): Promise<string> {
  const response = await page.request.get(path);
  expect(response.status(), path).toBe(200);
  return response.text();
}

/** An XML document as the browser parses it: its root and namespace, or the parse error. */
const parseXml = (page: Page, text: string) =>
  page.evaluate(
    ({ text, sitemapNs }) => {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const error = doc.getElementsByTagName('parsererror')[0]?.textContent ?? null;
      const root = doc.documentElement;
      const locs = [...doc.getElementsByTagNameNS(sitemapNs, 'loc')].map((l) => l.textContent);
      return { error, root: root.localName, ns: root.namespaceURI, locs };
    },
    { text, sitemapNs: SITEMAP_NS },
  );

// --- The feed ---

interface Feed {
  error: string | null;
  root: string;
  version: string | null;
  channel: { title: string; description: string; link: string };
  items: { title: string; link: string; pubDate: string; body: string }[];
}

let feed: Feed | undefined;

When('I read the feed', async ({ visitor }) => {
  const page = await visitor.open('/');
  const text = await fetchText(page, '/rss.xml');
  feed = await page.evaluate(
    ({ text, contentNs }) => {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const child = (node: Element | undefined, name: string) =>
        [...(node?.children ?? [])].find((c) => c.localName === name && !c.namespaceURI)
          ?.textContent ?? '';
      const channel = doc.getElementsByTagName('channel')[0];
      const items = [...doc.getElementsByTagName('item')].map((item) => {
        const html = item.getElementsByTagNameNS(contentNs, 'encoded')[0]?.textContent ?? '';
        return {
          title: child(item, 'title'),
          link: child(item, 'link'),
          pubDate: child(item, 'pubDate'),
          body: new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '',
        };
      });
      return {
        error: doc.getElementsByTagName('parsererror')[0]?.textContent ?? null,
        root: doc.documentElement.localName,
        version: doc.documentElement.getAttribute('version'),
        channel: {
          title: child(channel, 'title'),
          description: child(channel, 'description'),
          link: child(channel, 'link'),
        },
        items,
      };
    },
    { text, contentNs: CONTENT_NS },
  );
});

const readFeed = () => {
  if (!feed) throw new Error('The feed has not been read.');
  return feed;
};

Then("the feed is RSS, named and described from the site copy, linking the site's address", () => {
  const { error, root, version, channel } = readFeed();
  const site = loadSite();
  expect(error).toBeNull();
  expect({ root, version }).toEqual({ root: 'rss', version: '2.0' });
  expect(channel).toEqual({ title: site.name, description: site.description, link: SITE_ADDRESS });
});

Then(
  'it holds one item for every published post, in the order of the posts list',
  async ({ visitor }) => {
    const page = await visitor.open('/posts/', { reuse: true });
    const listed = await page
      .getByRole('main')
      .getByRole('listitem')
      .locator('a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
    expect(listed.length).toBe(publishedPosts().length);
    expect(readFeed().items.map((item) => pathOf(item.link))).toEqual(listed);
  },
);

Then("each item links the post's page at the site's address and carries its title and date", () => {
  const items = new Map(readFeed().items.map((item) => [item.link, item]));
  for (const post of publishedPosts()) {
    const item = items.get(onSite(`/posts/${encodeURIComponent(post.id)}/`));
    expect(item, post.id).toBeDefined();
    expect(squash(item?.title), post.id).toBe(post.title);
    expect(isoDay(new Date(item?.pubDate ?? '')), post.id).toBe(post.day);
  }
});

Then("each item carries the whole body the post's page shows", async ({ visitor }) => {
  const { items } = readFeed();
  expect(items.length).toBeGreaterThan(0);
  for (const item of items) {
    const path = pathOf(item.link) ?? item.link;
    const page = await visitor.open(path, { reuse: true });
    const shown = await page.getByRole('main').locator('article .post-body').textContent();
    expect(squash(shown), path).not.toBe('');
    expect(squash(item.body), path).toBe(squash(shown));
  }
});

// --- Every page names the feed ---

const named = new Map<string, string[]>();

When('I open every page of the site and note the feeds it names', async ({ visitor }) => {
  named.clear();
  for (const route of pageRoutes('dist')) {
    const page = await visitor.open(route.url, { reuse: true });
    named.set(
      route.url,
      await page
        .locator('head link[rel="alternate"][type="application/rss+xml"]')
        .evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href)),
    );
  }
});

Then('each page names the feed for feed readers', ({ visitor }) => {
  const feedUrl = new URL('/rss.xml', visitor.page.url()).href;
  expect(named.size).toBeGreaterThan(1);
  for (const [url, links] of named) expect(links, url).toEqual([feedUrl]);
});

// --- The sitemap ---

let sitemap: { index: Awaited<ReturnType<typeof parseXml>>; sitemaps: string[][] } | undefined;
let sitemapErrors: string[] = [];

When('I read the sitemap', async ({ visitor }) => {
  const page = await visitor.open('/');
  const parsed = await parseXml(page, await fetchText(page, `/${SITEMAP}`));
  sitemapErrors = parsed.error ? [`/${SITEMAP}: ${parsed.error}`] : [];
  const sitemaps: string[][] = [];
  for (const loc of parsed.locs) {
    const path = pathOf(loc ?? '');
    expect(path, `${loc} is not at the site's address`).toBeDefined();
    const child = await parseXml(page, await fetchText(page, path ?? ''));
    if (child.error) sitemapErrors.push(`${path}: ${child.error}`);
    if (child.root !== 'urlset' || child.ns !== SITEMAP_NS)
      sitemapErrors.push(`${path}: no urlset`);
    sitemaps.push(child.locs.map((l) => l ?? ''));
  }
  sitemap = { index: parsed, sitemaps };
});

Then('it parses as a sitemap index whose sitemaps each parse', () => {
  if (!sitemap) throw new Error('The sitemap has not been read.');
  expect(sitemapErrors).toEqual([]);
  expect({ root: sitemap.index.root, ns: sitemap.index.ns }).toEqual({
    root: 'sitemapindex',
    ns: SITEMAP_NS,
  });
  expect(sitemap.sitemaps.length).toBeGreaterThan(0);
});

Then(
  "together they list every page of the site but the not-found page, each once, at the site's address",
  () => {
    if (!sitemap) throw new Error('The sitemap has not been read.');
    const listed = sitemap.sitemaps.flat();
    const pages = pageRoutes('dist')
      .filter((route) => route.kind === 'page')
      .map((route) => onSite(route.url));
    expect(pages.length).toBeGreaterThan(1);
    expect([...listed].sort()).toEqual([...pages].sort());
  },
);

// --- robots.txt ---

let robots = '';

When('I read robots.txt', async ({ visitor }) => {
  robots = await fetchText(await visitor.open('/'), '/robots.txt');
});

/** robots.txt's records, as lowercase field names with their values. */
const records = () =>
  robots
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((line) => line !== '')
    .map((line) => {
      const [field = '', ...rest] = line.split(':');
      return { field: field.trim().toLowerCase(), value: rest.join(':').trim() };
    });

Then('it lets every crawler read every page', () => {
  const lines = records();
  expect(lines).toContainEqual({ field: 'user-agent', value: '*' });
  expect(lines.filter((l) => l.field === 'disallow' && l.value !== '')).toEqual([]);
});

Then(
  "it names the sitemap at the site's address, which answers with the sitemap",
  async ({ visitor }) => {
    const named = records()
      .filter((l) => l.field === 'sitemap')
      .map((l) => l.value);
    expect(named).toEqual([onSite(`/${SITEMAP}`)]);
    const path = pathOf(named[0] ?? '') ?? '';
    const parsed = await parseXml(visitor.page, await fetchText(visitor.page, path));
    expect({ error: parsed.error, root: parsed.root }).toEqual({
      error: null,
      root: 'sitemapindex',
    });
  },
);
