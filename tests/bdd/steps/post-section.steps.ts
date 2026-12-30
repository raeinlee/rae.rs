// Steps for features/verification/post-section.feature (R-CNT-03, R-CRY-02, R-CRY-03, R-CRY-09,
// R-CRY-11) and page-matches-document.feature (R-CRY-01), on the served site. Hashes and the proof's check are worked out here with node:crypto
// from §4.4.3, not with the site's own code, and from nothing but what a reader sees on the page.
// Words come from site.yml (§2.3).

import { createHash } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { loadSite } from '../../../src/lib/content/site.ts';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import { Then, When } from './fixtures.ts';
import { publishedPosts } from './posts.steps.ts';
import { servedRecords } from './published-documents.steps.ts';

const { posts, chain } = loadSite();
const copy = posts.verification;
const HASH = /^[0-9a-f]{64}$/;
const sha256 = (...parts: (string | Buffer)[]) =>
  parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest();

/**
 * The section, found by its id: finding it by role and name, then measuring the text in it, crashes
 * Playwright's Firefox 1572 every time. The first scenario checks its role and name.
 */
const sectionOf = (page: Page) => page.locator('article section[aria-labelledby="verification"]');
const tip = () => String(servedRecords().at(-1));
const tipHeader = () => JSON.parse(tip()).header as { height: number; root: string };

/** The 64-character hashes under a label, visible or not. */
const hashesUnder = (page: Page, label: string) =>
  sectionOf(page)
    .locator('dt')
    .filter({ hasText: label })
    .evaluate((dt) => {
      const values: string[] = [];
      for (let el = dt.nextElementSibling; el?.localName === 'dd'; el = el.nextElementSibling) {
        values.push((el.textContent ?? '').trim());
      }
      return values;
    });

let post: { id: string };

When('I open a published post', async ({ visitor }) => {
  post = publishedPosts()[0] as { id: string };
  await visitor.open(`/posts/${post.id}/`);
});

Then(
  'the post ends with a verification section, which shows its content hash',
  async ({ visitor }) => {
    const section = sectionOf(visitor.page);
    await expect(section).toBeVisible();
    await expect(section).toHaveRole('region');
    await expect(section).toHaveAccessibleName(copy.heading);
    expect(await section.evaluate((el) => el === el.closest('article')?.lastElementChild)).toBe(
      true,
    );
    await expect(section.getByText(copy.hashLabel, { exact: true })).toBeVisible();
    await expect(section.getByText(HASH).filter({ visible: true })).toHaveCount(1);
  },
);

Then("the section links the post's published document", async ({ visitor }) => {
  const path = `/posts/${post.id}.md`;
  const link = sectionOf(visitor.page).getByRole('link', { name: path, exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', path);
});

Then(
  'the section gives the command that downloads the document and hashes it',
  async ({ visitor }) => {
    const command = `curl -s ${SITE_ADDRESS}posts/${post.id}.md | sha256sum`;
    const section = sectionOf(visitor.page);
    await expect(section.getByText(copy.commandLabel, { exact: true })).toBeVisible();
    await expect(section.getByText(command, { exact: true })).toBeVisible();
  },
);

Then('the root and the inclusion proof stay closed until I open them', async ({ visitor }) => {
  const section = sectionOf(visitor.page);
  const root = section.getByText(tipHeader().root, { exact: true });
  const proof = section.locator('details').getByText(HASH);
  await expect(root).toBeHidden();
  await section.getByText(copy.proof, { exact: true }).click();
  await expect(root).toBeVisible();
  expect(await proof.count()).toBeGreaterThan(1);
  for (const hash of await proof.all()) await expect(hash).toBeVisible();
});

Then("no block's hash is on the page", async ({ visitor }) => {
  const html = await visitor.page.content();
  for (const record of servedRecords().map(String)) {
    const header = record.slice('{"header":'.length, record.lastIndexOf(',"sig":'));
    expect(html).not.toContain(sha256(header).toString('hex'));
  }
});

When("I follow the section's link to the block", async ({ visitor }) => {
  const name = chain.block.replaceAll('{height}', String(tipHeader().height));
  await sectionOf(visitor.page).getByRole('link', { name, exact: true }).click();
});

Then('the chain page opens at the newest block', async ({ visitor }) => {
  const anchor = `block-${tipHeader().height}`;
  await expect(visitor.page).toHaveURL(new RegExp(`/chain/#${anchor}$`));
  await expect(visitor.page.locator(`#${anchor}`)).toBeInViewport();
});

interface Shown {
  id: string;
  /** The main heading's text exactly as the page holds it. */
  heading: string | null;
  hash: string;
  root: string;
  index: number;
  size: number;
  proof: string[];
  download: Buffer;
}
let shown: Shown[] = [];

/** The proof's label up to its first placeholder, and a pattern that reads the numbers in it. */
const STEPS_START = copy.stepsLabel.split('{')[0] as string;
const STEPS = new RegExp(
  copy.stepsLabel
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace('{index}', '(?<index>\\d+)')
    .replace('{size}', '(?<size>\\d+)'),
);

When('I open every published post and download its document', async ({ visitor, request }) => {
  shown = [];
  for (const { id } of publishedPosts()) {
    const page = await visitor.open(`/posts/${id}/`, { reuse: true });
    const label = await sectionOf(page)
      .locator('dt')
      .filter({ hasText: STEPS_START })
      .textContent();
    const place = STEPS.exec(label ?? '')?.groups ?? {};
    const response = await request.get(`/posts/${id}.md`, { maxRedirects: 0 });
    expect(response.status(), id).toBe(200);
    shown.push({
      id,
      heading: await page.getByRole('main').getByRole('heading', { level: 1 }).textContent(),
      hash: (await hashesUnder(page, copy.hashLabel)).join(),
      root: (await hashesUnder(page, copy.rootLabel)).join(),
      index: Number(place.index),
      size: Number(place.size),
      proof: await hashesUnder(page, STEPS_START),
      download: await response.body(),
    });
  }
  expect(shown.length).toBeGreaterThan(1);
});

Then('the SHA-256 of each download is the content hash its page shows', () => {
  for (const { id, hash, download } of shown) {
    expect(hash, id).toBe(sha256(download).toString('hex'));
  }
});

Then("each page's heading is, character for character, the title in its document", () => {
  // A document's second line is its fields, as JSON (§4.4.5).
  const titles = shown.map(({ id, download }) => {
    const { title } = JSON.parse(download.toString().split('\n')[1] ?? '') as { title: string };
    return [id, title];
  });
  expect(shown.map(({ id, heading }) => [id, heading])).toEqual(titles);
});

/** The root that a proof's hashes lead to from the leaf at `index` of `size` (§4.4.3's PATH). */
function rootFrom(leaf: Buffer, index: number, size: number, proof: string[]): Buffer {
  const last = proof.at(-1);
  if (size === 1 || last === undefined) {
    expect([size, proof.length]).toEqual([1, 0]);
    return leaf;
  }
  let split = 1;
  while (split * 2 < size) split *= 2;
  const sibling = Buffer.from(last, 'hex');
  const rest = proof.slice(0, -1);
  return index < split
    ? sha256('\u0001', rootFrom(leaf, index, split, rest), sibling)
    : sha256('\u0001', sibling, rootFrom(leaf, index - split, size - split, rest));
}

Then("each page's inclusion proof rebuilds the root its page shows", () => {
  for (const { id, hash, root, index, size, proof } of shown) {
    expect(index, id).toBeLessThan(size);
    const leaf = sha256('\0', Buffer.from(hash, 'hex'), `posts/${id}.md`);
    expect(rootFrom(leaf, index, size, proof).toString('hex'), id).toBe(root);
  }
});

Then("that root is the one the chain's newest block commits to", () => {
  expect(new Set(shown.map(({ root }) => root))).toEqual(new Set([tipHeader().root]));
});

Then(
  'the TEST-chain label is visible in the verification section, above every hash',
  async ({ visitor }) => {
    const section = sectionOf(visitor.page);
    const label = section.getByText(chain.testLabel, { exact: true });
    await expect(label).toBeVisible();
    const bottom = await label.evaluate((el) => el.getBoundingClientRect().bottom);
    const tops = await section
      .getByText(HASH)
      .filter({ visible: true })
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
    expect(tops.length).toBeGreaterThan(0);
    expect(Math.min(...tops)).toBeGreaterThan(bottom);
  },
);
