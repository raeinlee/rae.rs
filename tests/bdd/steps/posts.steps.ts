// Steps for features/site/posts.feature (R-CNT-02, R-CNT-07). The expected posts, titles, dates
// and tags come from the post files the build reads (the owner's folder, or the mock one when it
// is empty), and labels from site.yml (§2.3), never from the steps.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import {
  collectionSource,
  contentRootName,
  entryId,
} from '../../../src/lib/content/collections.ts';
import { isoDay } from '../../../src/lib/content/dates.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { copyDir, finishedBuild, useSampleSite, writeEntry } from './site-build.ts';

const squash = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();
const href = (id: string) => `/posts/${encodeURIComponent(id)}/`;
/** Text that Markdown, MDX or typographic quotes would change on the way to the page. */
const SYNTAX = /[#*_`$<>|{}[\]\\!~='"]|--|\.\.\.|^\s*([-+]|\d+\.|import\b|export\b)/;

/** A post file: its address, title, summary, language, day and tags, and its first paragraph of plain text. */
function readPost(file: string) {
  const [, head = '', body = ''] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(
    readFileSync(file, 'utf8'),
  ) ?? [file];
  const data = parse(head) as {
    title: string;
    summary: string;
    lang?: string;
    date: string;
    tags?: string[];
    draft?: boolean;
  };
  const plain = body.split(/\n\s*\n/).map(squash);
  return {
    id: entryId(file),
    title: squash(data.title),
    summary: data.summary,
    lang: data.lang ?? 'en',
    day: isoDay(new Date(data.date)),
    tags: data.tags ?? [],
    draft: data.draft === true,
    plain: plain.find((p) => p !== '' && !SYNTAX.test(p)),
  };
}

/** Every post the served site was built from, drafts included. */
function servedPosts() {
  const source = collectionSource('posts', process.env, process.cwd());
  const dir = join(contentRootName(process.env), source === 'mock' ? '_mock/posts' : 'posts');
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.mdx?$/.test(name))
    .map((name) => readPost(join(dir, name)));
}

/** Every published post the served site was built from. */
export const publishedPosts = () => servedPosts().filter((post) => !post.draft);

/** Every draft post the served site was built from. */
export const draftPosts = () => servedPosts().filter((post) => post.draft);

let listed: { href: string; title: string; datetime: string; date: string }[] = [];

When('I open the posts list', async ({ visitor }) => {
  const page = await visitor.open('/posts/');
  listed = await page
    .getByRole('main')
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => ({
        href: item.querySelector('a')?.getAttribute('href') ?? '',
        title: (item.querySelector('a')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        datetime: item.querySelector('time')?.getAttribute('datetime') ?? '',
        date: (item.querySelector('time')?.textContent ?? '').trim(),
      })),
    );
});

Then('the list holds every published post, each linked to its own page', () => {
  const expected = publishedPosts().map((p) => href(p.id));
  expect(expected.length).toBeGreaterThan(0);
  expect(listed.map((l) => l.href).sort()).toEqual(expected.sort());
});

Then('each post in the list shows its title and its date', () => {
  const posts = new Map(publishedPosts().map((p) => [href(p.id), p]));
  const wanted = listed.map((l) => {
    const post = posts.get(l.href);
    return { href: l.href, title: post?.title, datetime: post?.day, date: post?.day };
  });
  expect(listed).toEqual(wanted);
});

Then('the posts are listed newest first', () => {
  const days = listed.map((l) => l.datetime);
  expect(days.length).toBeGreaterThan(1);
  expect(days).toEqual([...days].sort().reverse());
});

type Post = ReturnType<typeof readPost>;
let pages: { post: Post; heading: string; times: string[]; items: string[]; text: string }[] = [];

When('I open the page of every published post', async ({ visitor }) => {
  pages = [];
  for (const post of publishedPosts()) {
    const main = (await visitor.open(href(post.id))).getByRole('main');
    pages.push({
      post,
      heading: squash(await main.getByRole('heading', { level: 1 }).textContent()),
      times: await main
        .locator('time')
        .evaluateAll((all) => all.map((t) => `${t.getAttribute('datetime')} ${t.textContent}`)),
      items: (await main.getByRole('listitem').allTextContents()).map(squash),
      text: squash(await main.textContent()),
    });
  }
  expect(pages.length).toBeGreaterThan(0);
});

Then("each page's main heading is the post's title", () => {
  expect(pages.map((p) => p.heading)).toEqual(pages.map((p) => p.post.title));
});

Then("each page shows the post's date and every one of its tags", () => {
  const { posts } = loadSite();
  for (const { post, times, items, text } of pages) {
    expect(times, post.id).toContain(`${post.day} ${post.day}`);
    expect(text, post.id).toContain(squash(posts.dateLabel));
    if (post.tags.length > 0) expect(text, post.id).toContain(squash(posts.tagsLabel));
    for (const tag of post.tags) expect(items, post.id).toContain(squash(tag));
  }
});

Then("each page shows the post's body", () => {
  for (const { post, text } of pages) {
    expect(post.plain, `${post.id} has no plain paragraph to look for`).toBeDefined();
    expect(text, post.id).toContain(post.plain);
  }
});

// --- Maths and code (R-CNT-07): test data in a copy of the sample site, built for preview ---

const SCENARIO_POST = 'scenario-maths-and-code';
const SCENARIO_TEXT = `---
title: "Scenario post with maths and code"
summary: "Test data for the maths and code scenario."
date: 2026-02-01
---

Inline maths: $a^2 + b^2 = c^2$.

$$
\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}
$$

\`\`\`ts
export const answer: number = 42; // a comment
\`\`\`
`;

Given('a copy of the sample site with a post that holds maths and code', () => {
  useSampleSite();
  writeEntry('posts', `${SCENARIO_POST}.md`, SCENARIO_TEXT);
});

When("I open that post's page in the build", async ({ visitor }) => {
  const build = finishedBuild();
  expect(build.status, build.output).toBe(0);
  visitor.servedFrom = join(copyDir(), 'dist');
  await visitor.open(href(SCENARIO_POST));
});

Then('its inline and display maths show as MathML', async ({ visitor }) => {
  const main = visitor.page.getByRole('main');
  await expect(main.locator('math[display="block"]')).toHaveCount(1);
  await expect(main.locator('math:not([display="block"])')).toHaveCount(1);
  expect(await main.textContent()).not.toContain('$');
});

Then('its code shows in more than one colour', async ({ visitor }) => {
  const colours = await visitor.page
    .getByRole('main')
    .locator('pre span')
    .evaluateAll((spans) => [...new Set(spans.map((s) => getComputedStyle(s).color))]);
  expect(colours.length).toBeGreaterThan(1);
});

// "Script" means script a browser runs. A JSON-LD data block is structured data, not client JS,
// so it is the one <script> element a page may hold (whitepaper §4.5, ADR-0064).
Then('the page holds no script', async ({ visitor }) => {
  await expect(visitor.page.locator('script:not([type="application/ld+json" i])')).toHaveCount(0);
  const scripts = visitor.loaded.filter((r) => r.request().resourceType() === 'script');
  expect(scripts.map((r) => r.url())).toEqual([]);
});
