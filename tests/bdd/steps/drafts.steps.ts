// Steps for features/content/drafts.feature (R-CNT-04, R-PUB-05). The served site's drafts are
// the mock tree's drafts/ (posts.steps.ts); their titles, summaries and addresses come from those
// files, copy from site.yml (§2.3). Drafts are looked for where a visitor, a feed reader or a
// crawler would find them. "No posts yet" reuses the empty-states steps.

import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { draftPosts } from './posts.steps.ts';
import { builtFiles, encodedForms, filesWithNames, plainForms } from './redaction.steps.ts';
import {
  copyDir,
  frontmatter,
  lockFolder,
  SCENARIO_CONTENT,
  useSampleSite,
  writeEntry,
} from './site-build.ts';

const address = (id: string) => `/posts/${encodeURIComponent(id)}/`;

/** The served site's drafts; the mock draft guarantees there is one to look for. */
function drafts() {
  const found = draftPosts();
  expect(found.length, 'the served site was built from no draft post').toBeGreaterThan(0);
  return found;
}

// --- The draft's own address ---

const answered = new Map<string, { status: number; heading: string }>();

When('I open the address of every draft post', async ({ visitor }) => {
  answered.clear();
  for (const draft of drafts()) {
    const heading = (await visitor.open(address(draft.id)))
      .getByRole('main')
      .getByRole('heading', { level: 1 });
    answered.set(address(draft.id), {
      status: visitor.response.status(),
      heading: (await heading.count()) === 1 ? ((await heading.textContent()) ?? '').trim() : '',
    });
  }
});

Then(
  'each answers with status {int} and shows the not-found heading',
  ({ $testInfo: _info }, status: number) => {
    const { heading } = loadSite().notFound;
    expect(answered.size).toBeGreaterThan(0);
    expect([...answered].map(([url, a]) => `${url}: ${a.status} ${a.heading}`)).toEqual(
      [...answered.keys()].map((url) => `${url}: ${status} ${heading}`),
    );
  },
);

// --- Every file in dist/ (read by the redaction steps) ---

Then(
  "no file contains a draft's title, summary or address, in any letter case, plain or escaped",
  () => {
    const words = drafts().flatMap((d) => [d.title, d.summary, d.id, address(d.id)]);
    const forms = (word: string) => [...plainForms(word), ...encodedForms(word)];
    expect(filesWithNames(builtFiles, words, forms, 'draft word')).toEqual([]);
  },
);

// --- The latest posts and the posts list ---

Then('neither the home page nor the posts list links a draft', async ({ visitor }) => {
  const draftAddresses = drafts().map((d) => address(d.id));
  const links: string[] = [];
  for (const url of ['/', '/posts/']) {
    const page = await visitor.open(url, { reuse: true });
    const hrefs = await page
      .getByRole('main')
      .locator('a[href]')
      .evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.length, url).toBeGreaterThan(0);
    links.push(...hrefs.filter((h) => draftAddresses.some((d) => h.startsWith(d.slice(0, -1)))));
  }
  expect(links).toEqual([]);
});

// --- Builds of a scenario's own content ---

/** Fictional posts for scenario builds only, not mock-marked so production builds them. */
const ONLY_DRAFT = 'scenario-only-draft';
const SCENARIO_DRAFTS = `${SCENARIO_CONTENT}/drafts`;
const UNDECLARED = 'scenario-undeclared-draft-field';
const postFields = (title: string, date: string) => [
  `title: "${title}"`,
  'summary: "A fictional post written by a scenario."',
  `date: ${date}`,
];

Given('a copy of the sample site whose only post is in drafts\\/', () => {
  const dir = useSampleSite();
  rmSync(join(dir, 'posts'), { recursive: true, force: true });
  // Its draft key would stop any build that read it: one more sign that none does.
  writeEntry(
    'drafts/posts',
    `${ONLY_DRAFT}.md`,
    frontmatter([
      ...postFields('Scenario draft that stays unpublished', '2026-05-01'),
      'draft: true',
    ]),
  );
});

Given('the drafts\\/ folder can be neither listed nor read', () => {
  const drafts = join(copyDir(), SCENARIO_DRAFTS);
  lockFolder(drafts);
  // Without this, a run with every permission (as root) would prove nothing.
  expect(() => readdirSync(drafts)).toThrow();
});

Then('no page of that build links the posts list or the draft', () => {
  const dist = join(copyDir(), 'dist');
  expect(existsSync(join(dist, 'posts', ONLY_DRAFT))).toBe(false);
  const pages = pageRoutes(dist);
  expect(pages.length).toBeGreaterThan(1);
  const wrong = pages.flatMap(({ url, file }) =>
    [...readFileSync(join(dist, file), 'utf8').matchAll(/href="(\/posts(?:\/[^"]*)?)"/g)].map(
      (m) => `${url} links ${m[1]}`,
    ),
  );
  expect(wrong).toEqual([]);
});

Given('a copy of the sample site with a post that has no draft field', () => {
  useSampleSite();
  writeEntry(
    'posts',
    `${UNDECLARED}.md`,
    frontmatter(postFields('Scenario post that never says draft', '2026-05-01')),
  );
});

Then('that post has its own page, and the posts list, the home page and the feed link it', () => {
  const dist = join(copyDir(), 'dist');
  const link = address(UNDECLARED);
  expect(existsSync(join(dist, 'posts', UNDECLARED, 'index.html'))).toBe(true);
  for (const file of ['posts/index.html', 'index.html']) {
    expect(readFileSync(join(dist, file), 'utf8'), file).toContain(`href="${link}"`);
  }
  expect(readFileSync(join(dist, 'rss.xml'), 'utf8')).toContain(`${link}</link>`);
});

Given('a copy of the sample site with a published post that has a draft key', () => {
  useSampleSite();
  writeEntry(
    'posts',
    'scenario-draft-key.md',
    frontmatter([...postFields('Scenario post with a draft key', '2026-05-01'), 'draft: false']),
  );
});

Given('a copy of the sample site with a file at a path the publishable tree does not allow', () => {
  useSampleSite();
  writeEntry(
    'notes',
    'scenario-notes.txt',
    'Fictional notes a scenario left in the content folder.\n',
  );
});
