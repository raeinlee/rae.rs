// Steps for features/site/metadata.feature (R-CNT-05, R-NFR-05, R-CNT-08; ADR-0063), on the
// served build. Every page in dist/ is opened and its head read as a browser parses it. Expected
// titles and descriptions come from the post and work files and from site.yml (§2.3), expected
// addresses from the site's one address (ADR-0062), never from the pages' own code.

import { expect } from '@playwright/test';
import { pageRoutes, type RouteKind } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import { Then, When } from './fixtures.ts';
import { publishedPosts } from './posts.steps.ts';
import { workEntries } from './work.steps.ts';

/** Search engines and G-HTML allow browser titles of this many characters (ADR-0050). */
const TITLE_LIMIT = 70;

interface Head {
  url: string;
  kind: RouteKind;
  title: string;
  /** The content of every <meta>, by its name or property. */
  metas: Record<string, string[]>;
  canonicals: string[];
  jsonLd: string[];
}

const onSite = (path: string) => new URL(path, SITE_ADDRESS).href;
const postAddress = (id: string) => `/posts/${encodeURIComponent(id)}/`;
const workAddress = (id: string) => `/work/${encodeURIComponent(id)}/`;

let heads: Head[] = [];

When('I open every page of the site and read its metadata', async ({ visitor }) => {
  heads = [];
  for (const route of pageRoutes('dist')) {
    const page = await visitor.open(route.url, { reuse: true });
    const head = await page.evaluate(() => {
      const metas: Record<string, string[]> = {};
      for (const meta of document.head.querySelectorAll('meta[name], meta[property]')) {
        const key = meta.getAttribute('property') ?? meta.getAttribute('name') ?? '';
        metas[key] = [...(metas[key] ?? []), meta.getAttribute('content') ?? ''];
      }
      return {
        title: document.title,
        metas,
        canonicals: [...document.querySelectorAll('link[rel~="canonical"]')].map(
          (link) => link.getAttribute('href') ?? '',
        ),
        jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map(
          (script) => script.textContent ?? '',
        ),
      };
    });
    heads.push({ url: route.url, kind: route.kind, ...head });
  }
  expect(heads.length).toBeGreaterThan(1);
});

const headAt = (url: string) => {
  const head = heads.find((h) => h.url === url);
  if (!head) throw new Error(`${url} was not opened.`);
  return head;
};
const one = (head: Head, key: string) => {
  expect(head.metas[key], `${head.url} ${key}`).toHaveLength(1);
  return head.metas[key]?.[0] ?? '';
};
const notFound = () => heads.filter((h) => h.kind === 'not-found');
const isPost = (head: Head) => /^\/posts\/[^/]+\/$/.test(head.url);

/** The whole title and description each page should have, from the content and site.yml. */
function expectedCopy(): Map<string, { title: string; description: string }> {
  const site = loadSite();
  const copy = new Map([
    ['/', { title: site.home.title, description: site.description }],
    ['/posts/', { title: site.posts.listTitle, description: site.meta.postsDescription }],
    ['/work/', { title: site.work.title, description: site.meta.workDescription }],
    ['/about/', { title: site.about.title, description: site.meta.aboutDescription }],
    ['/chain/', { title: site.chain.title, description: site.meta.chainDescription }],
    ['/key/', { title: site.key.title, description: site.meta.keyDescription }],
    ['/verify/', { title: site.verify.title, description: site.meta.verifyDescription }],
    ['/404.html', { title: site.notFound.title, description: site.meta.notFoundDescription }],
  ]);
  for (const post of publishedPosts()) {
    copy.set(postAddress(post.id), { title: post.title, description: post.summary });
  }
  for (const { id, data } of workEntries()) {
    const shown = data.orgVisibility === 'redacted' ? (data.orgDescriptor ?? '') : data.org;
    copy.set(workAddress(id), { title: data.title, description: `${data.role}, ${shown}` });
  }
  return copy;
}

// --- Canonical addresses ---

Then(
  "every page but the not-found page names its own address at the site's address as canonical",
  () => {
    const pages = heads.filter((h) => h.kind === 'page');
    expect(pages.length).toBeGreaterThan(1);
    for (const head of pages) expect(head.canonicals, head.url).toEqual([onSite(head.url)]);
  },
);

Then('the not-found page names no canonical address', () => {
  expect(notFound()).toHaveLength(1);
  for (const head of notFound()) expect(head.canonicals, head.url).toEqual([]);
});

// --- Unique titles and descriptions ---

Then('every page has a title and a description', () => {
  for (const head of heads) {
    expect(head.title.trim(), head.url).not.toBe('');
    expect(one(head, 'description').trim(), head.url).not.toBe('');
  }
});

const duplicates = (values: string[]) => values.filter((v, i) => values.indexOf(v) !== i);

Then('no two pages share a title', () => {
  expect(duplicates(heads.map((h) => h.title))).toEqual([]);
});

Then('no two pages share a description', () => {
  expect(duplicates(heads.map((h) => one(h, 'description')))).toEqual([]);
});

// --- Where titles and descriptions come from ---

/** True when `shown` is `full`, or `full` shortened to the browser-title limit with "…". */
const showsTitle = (shown: string, full: string) =>
  full.length <= TITLE_LIMIT
    ? shown === full
    : shown.length <= TITLE_LIMIT && shown.endsWith('…') && full.startsWith(shown.slice(0, -1));

function checkCopy(urls: (url: string) => boolean) {
  const copy = expectedCopy();
  const checked = heads.filter((h) => urls(h.url));
  expect(checked.length).toBeGreaterThan(0);
  for (const head of checked) {
    const wanted = copy.get(head.url);
    expect(wanted, `${head.url} has no expected title`).toBeDefined();
    expect(showsTitle(head.title, wanted?.title ?? ''), `${head.url}: ${head.title}`).toBe(true);
    expect(one(head, 'description'), head.url).toBe(wanted?.description);
  }
}

Then("each post's page is titled by the post's title and described by its summary", () => {
  expect(heads.filter(isPost)).toHaveLength(publishedPosts().length);
  checkCopy((url) => /^\/posts\/[^/]+\/$/.test(url));
});

Then(
  "each work entry's page is titled by the entry's title and described by its role and its organisation or descriptor",
  () => {
    expect(heads.filter((h) => /^\/work\/[^/]+\/$/.test(h.url))).toHaveLength(workEntries().length);
    checkCopy((url) => /^\/work\/[^/]+\/$/.test(url));
  },
);

Then(
  'the home, posts list, work list, about and not-found pages take their titles and descriptions from site.yml',
  () => {
    const pages = ['/', '/posts/', '/work/', '/about/', '/404.html'];
    for (const url of pages) headAt(url);
    checkCopy((url) => pages.includes(url));
  },
);

Then(
  "a title longer than 70 characters is shortened in the browser's title and kept whole in the card titles",
  () => {
    for (const head of heads) {
      const card = one(head, 'og:title');
      expect(showsTitle(head.title, card), `${head.url}: ${head.title} / ${card}`).toBe(true);
      expect(one(head, 'twitter:title'), head.url).toBe(card);
    }
  },
);

// --- Open Graph and Twitter cards ---

Then("each page's Open Graph and Twitter tags carry its whole title and its description", () => {
  const copy = expectedCopy();
  for (const head of heads) {
    const wanted = copy.get(head.url);
    expect(wanted, `${head.url} has no expected title`).toBeDefined();
    const description = one(head, 'description');
    expect([one(head, 'og:title'), one(head, 'twitter:title')], head.url).toEqual([
      wanted?.title,
      wanted?.title,
    ]);
    expect([one(head, 'og:description'), one(head, 'twitter:description')], head.url).toEqual([
      description,
      description,
    ]);
  }
});

Then(
  "each page's Open Graph address is its canonical address, and its site name comes from site.yml",
  () => {
    const { name } = loadSite();
    for (const head of heads) {
      expect(head.metas['og:url'] ?? [], head.url).toEqual(head.canonicals);
      expect(one(head, 'og:site_name'), head.url).toBe(name);
    }
  },
);

Then(
  "each post's page is an Open Graph article published on the post's date, and every other page is a website",
  () => {
    const days = new Map(publishedPosts().map((p) => [postAddress(p.id), p.day]));
    for (const head of heads) {
      const day = days.get(head.url);
      expect(one(head, 'og:type'), head.url).toBe(day ? 'article' : 'website');
      expect(head.metas['article:published_time'] ?? [], head.url).toEqual(day ? [day] : []);
    }
  },
);

Then(
  "each post's page asks for a large image Twitter card, and every other page for a summary one",
  () => {
    expect(heads.filter(isPost)).toHaveLength(publishedPosts().length);
    for (const head of heads) {
      const card = isPost(head) ? 'summary_large_image' : 'summary';
      expect(one(head, 'twitter:card'), head.url).toBe(card);
    }
  },
);

// --- JSON-LD ---

/** The page's one block of JSON-LD, parsed. */
function jsonLdOf(head: Head): Record<string, unknown> {
  expect(head.jsonLd, `${head.url} JSON-LD blocks`).toHaveLength(1);
  const parsed: unknown = JSON.parse(head.jsonLd[0] ?? '');
  expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), head.url).toBe(
    true,
  );
  return parsed as Record<string, unknown>;
}

const SCHEMA = 'https://schema.org';
const personPages = () => [headAt('/'), headAt('/about/')];

/** The Person the home page describes, without its @context. */
function owner(): Record<string, unknown> {
  const { '@context': _context, ...person } = jsonLdOf(headAt('/'));
  return person;
}

Then("each post's page carries exactly one block of JSON-LD, and it parses as JSON", () => {
  const posts = heads.filter(isPost);
  expect(posts.length).toBeGreaterThan(0);
  for (const head of posts) jsonLdOf(head);
});

Then(
  "it is a schema.org BlogPosting with the post's title, summary, date, language, tags and canonical address",
  () => {
    for (const post of publishedPosts()) {
      const head = headAt(postAddress(post.id));
      expect(jsonLdOf(head), head.url).toMatchObject({
        '@context': SCHEMA,
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.summary,
        datePublished: post.day,
        inLanguage: post.lang,
        keywords: post.tags,
        url: onSite(head.url),
        mainEntityOfPage: onSite(head.url),
      });
    }
  },
);

Then('its author is the Person the home page describes', () => {
  const author = owner();
  for (const head of heads.filter(isPost)) {
    expect(jsonLdOf(head).author, head.url).toEqual(author);
  }
});

Then(
  'the home and about pages each carry exactly one block of JSON-LD, and it parses as JSON',
  () => {
    for (const head of personPages()) jsonLdOf(head);
  },
);

Then("it is a schema.org Person named from site.yml, at the site's address", () => {
  const { meta } = loadSite();
  for (const head of personPages()) {
    expect(jsonLdOf(head), head.url).toMatchObject({
      '@context': SCHEMA,
      '@type': 'Person',
      name: meta.personName,
      url: SITE_ADDRESS,
    });
  }
});

Then("no other page but a post's page carries JSON-LD", () => {
  const others = heads.filter((h) => !isPost(h) && h.url !== '/' && h.url !== '/about/');
  expect(others.length).toBeGreaterThan(0);
  for (const head of others) expect(head.jsonLd, head.url).toEqual([]);
});

// --- Redaction ---

const redacted = () => workEntries().filter((e) => e.data.orgVisibility === 'redacted');

Then(
  "no page's title, description, card tags or JSON-LD contain the name of a redacted organisation",
  () => {
    const names = redacted().map((e) => e.data.org.toLowerCase());
    for (const head of heads) {
      const text = [head.title, ...Object.values(head.metas).flat(), ...head.jsonLd]
        .join('\n')
        .toLowerCase();
      for (const name of names) expect(text.includes(name), `${head.url}: ${name}`).toBe(false);
    }
  },
);

Then("each redacted work entry's page is described by its descriptor", () => {
  for (const { id, data } of redacted()) {
    const head = headAt(workAddress(id));
    expect(one(head, 'description'), head.url).toContain(data.orgDescriptor ?? '');
  }
});
