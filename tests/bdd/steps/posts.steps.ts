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
  EXTENSIONS,
  entryId,
} from '../../../src/lib/content/collections.ts';
import { isoDay } from '../../../src/lib/content/dates.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { copyDir, finishedBuild, useSampleSite, writeEntry } from './site-build.ts';

interface SourcePost {
  id: string;
  title: string;
  day: string;
  tags: string[];
  /** The first paragraph of the body that is plain text, with no Markdown syntax in it. */
  plain: string | undefined;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
/** Characters that Markdown, MDX or typographic quotes would change on the way to the page. */
const SYNTAX = /[#*_`$<>|{}[\]\\!~='"]|--|\.\.\.|^\s*([-+]|\d+\.|import\b|export\b)/;

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

function readPost(file: string): SourcePost & { draft: boolean } {
  const match = FRONTMATTER.exec(readFileSync(file, 'utf8'));
  if (!match) throw new Error(`${file} has no frontmatter.`);
  const data = parse(match[1] as string) as Record<string, unknown>;
  const paragraphs = (match[2] as string).split(/\n\s*\n/).map(squash);
  return {
    id: entryId(file),
    title: squash(String(data.title)),
    day: isoDay(new Date(data.date as string)),
    tags: (data.tags as string[] | undefined) ?? [],
    draft: data.draft === true,
    plain: paragraphs.find((p) => p !== '' && !SYNTAX.test(p)),
  };
}

/** Every published post the served site was built from. */
function publishedPosts(): SourcePost[] {
  const source = collectionSource('posts', process.env, process.cwd());
  const dir = join(contentRootName(process.env), source === 'mock' ? '_mock/posts' : 'posts');
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => EXTENSIONS.posts.some((ext) => name.endsWith(`.${ext}`)))
    .map((name) => readPost(join(dir, name)))
    .filter((post) => !post.draft);
}

const href = (id: string) => `/posts/${encodeURIComponent(id)}/`;

interface Listed {
  href: string;
  title: string;
  datetime: string;
  date: string;
}

let listed: Listed[] = [];

When('I open the posts list', async ({ visitor }) => {
  const page = await visitor.open('/posts/');
  listed = await page
    .getByRole('main')
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => {
        const time = item.querySelector('time');
        return {
          href: item.querySelector('a')?.getAttribute('href') ?? '',
          title: (item.querySelector('a')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
          datetime: time?.getAttribute('datetime') ?? '',
          date: (time?.textContent ?? '').trim(),
        };
      }),
    );
});

Then('the list holds every published post, each linked to its own page', () => {
  const expected = publishedPosts().map((p) => href(p.id));
  expect(expected.length).toBeGreaterThan(0);
  expect(listed.map((l) => l.href).sort()).toEqual(expected.sort());
});

Then('each post in the list shows its title and its date', () => {
  const byHref = new Map(publishedPosts().map((p) => [href(p.id), p]));
  const shown = listed.map((l) => ({ title: l.title, datetime: l.datetime, date: l.date }));
  const wanted = listed.map((l) => {
    const post = byHref.get(l.href);
    return { title: post?.title, datetime: post?.day, date: post?.day };
  });
  expect(shown).toEqual(wanted);
});

Then('the posts are listed newest first', () => {
  const days = listed.map((l) => l.datetime);
  expect(days.length).toBeGreaterThan(1);
  expect(days).toEqual([...days].sort().reverse());
});

interface Shown {
  post: SourcePost;
  heading: string;
  times: { datetime: string; text: string }[];
  items: string[];
  text: string;
}

let pages: Shown[] = [];

When('I open the page of every published post', async ({ visitor }) => {
  pages = [];
  for (const post of publishedPosts()) {
    const page = await visitor.open(href(post.id));
    const main = page.getByRole('main');
    pages.push({
      post,
      heading: squash((await main.getByRole('heading', { level: 1 }).textContent()) ?? ''),
      times: await main
        .locator('time')
        .evaluateAll((all) =>
          all.map((t) => ({
            datetime: t.getAttribute('datetime') ?? '',
            text: t.textContent ?? '',
          })),
        ),
      items: (await main.getByRole('listitem').allTextContents()).map(squash),
      text: squash(await main.innerText()),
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
    expect(times, post.id).toContainEqual({ datetime: post.day, text: post.day });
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

// --- Maths and code (R-CNT-07) ---

const SCENARIO_POST = 'scenario-maths-and-code';

Given('a copy of the sample site with a post that holds maths and code', () => {
  useSampleSite();
  writeEntry(
    'posts',
    `${SCENARIO_POST}.md`,
    [
      '---',
      'title: "Scenario post with maths and code"',
      'summary: "Test data for the maths and code scenario."',
      'date: 2026-02-01',
      'tags: ["scenario"]',
      '---',
      '',
      'Inline maths: $a^2 + b^2 = c^2$.',
      '',
      '$$',
      '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}',
      '$$',
      '',
      '```ts',
      'const answer: number = 42; // a comment',
      'export function twice(text: string): string {',
      '  return `${text}${text}`;',
      '}',
      '```',
      '',
    ].join('\n'),
  );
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
  expect(await main.innerText()).not.toContain('$');
});

Then('its code shows in more than one colour', async ({ visitor }) => {
  const colours = await visitor.page
    .getByRole('main')
    .locator('pre span')
    .evaluateAll((spans) => [...new Set(spans.map((s) => getComputedStyle(s).color))]);
  expect(colours.length).toBeGreaterThan(1);
});

Then('the page holds no script', async ({ visitor }) => {
  await expect(visitor.page.locator('script')).toHaveCount(0);
  const scripts = visitor.loaded.filter((r) => r.request().resourceType() === 'script');
  expect(scripts.map((r) => r.url())).toEqual([]);
});
