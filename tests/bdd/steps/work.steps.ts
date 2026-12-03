// Steps for features/site/work.feature (R-CNT-02). The expected entries are read from the work
// folder the served build used, and the labels from site.yml (§2.3); the order is checked against
// the rule itself, pair by pair, not against the site's own sorting code.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';
import { parse } from 'yaml';
import {
  collectionSource,
  contentRoot,
  EXTENSIONS,
  entryId,
  workSchema,
} from '../../../src/lib/content/collections.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Then, When } from './fixtures.ts';

type Work = ReturnType<typeof workSchema.parse>;
interface Entry {
  id: string;
  data: Work;
}

const { work: labels } = loadSite();

/** The work entries of the served build: the owner's, or the mock ones when there are none. */
function workEntries(): Entry[] {
  const env = process.env;
  const cwd = process.cwd();
  const source = collectionSource('work', env, cwd);
  const dir = fileURLToPath(
    new URL(source === 'mock' ? '_mock/work/' : 'work/', contentRoot(env, cwd)),
  );
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => EXTENSIONS.work.some((ext) => file.endsWith(`.${ext}`)))
    .map((file) => {
      const text = readFileSync(`${dir}/${file}`, 'utf8');
      const yaml = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
      return { id: entryId(file), data: workSchema.parse(parse(yaml)) };
    });
}

const address = (id: string) => `/work/${id}/`;

When('I open the work list', async ({ visitor }) => {
  await visitor.open('/work/');
});

/** The links of the main content's list items, in page order. */
async function listedLinks(page: Page) {
  const links = page.getByRole('main').getByRole('listitem').getByRole('link');
  return Promise.all(
    (await links.all()).map(async (link) => ({
      href: (await link.getAttribute('href')) ?? '',
      name: (await link.textContent())?.trim() ?? '',
    })),
  );
}

Then(
  "it links once to the page of every work entry, named by the entry's title",
  async ({ visitor }) => {
    const entries = workEntries();
    expect(entries.length).toBeGreaterThan(1);
    const links = await listedLinks(visitor.page);
    const expected = entries.map((e) => ({ href: address(e.id), name: e.data.title }));
    const byHref = (a: { href: string }, b: { href: string }) => a.href.localeCompare(b.href);
    expect([...links].sort(byHref)).toEqual(expected.sort(byHref));
  },
);

/** A period's end for comparing: an entry with no end is still running, so it is the newest. */
const endOf = (data: Work) => data.period.end ?? '9999-12';

Then('the entries come featured first, then the newest period first', async ({ visitor }) => {
  const entries = new Map(workEntries().map((e) => [address(e.id), e.data]));
  const shown = (await listedLinks(visitor.page)).map((link) => {
    const data = entries.get(link.href);
    if (!data) throw new Error(`${link.href} is not a work entry`);
    return { href: link.href, data };
  });
  const outOfOrder = shown.slice(1).flatMap((b, i) => {
    const a = shown[i] as (typeof shown)[number];
    const fine =
      a.data.featured !== b.data.featured
        ? a.data.featured
        : endOf(a.data) !== endOf(b.data)
          ? endOf(a.data) > endOf(b.data)
          : a.data.period.start >= b.data.period.start;
    return fine ? [] : [`${a.href} before ${b.href}`];
  });
  expect(outOfOrder).toEqual([]);
});

When('I open the page of every work entry', () => {
  expect(workEntries().length).toBeGreaterThan(0);
});

/** The value a page gives under the label `term`, in its main content's description list. */
const fieldValue = (main: Locator, term: string) =>
  main
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${RegExp.escape(term)}\\s*$`) })
    .locator('xpath=following-sibling::dd[1]');

Then("each page's main heading is the entry's title", async ({ visitor }) => {
  for (const { id, data } of workEntries()) {
    const page = await visitor.open(address(id));
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(data.title);
  }
});

Then(
  "each page shows the entry's role, organisation or descriptor, period and stack, labelled from site.yml",
  async ({ visitor }) => {
    for (const { id, data } of workEntries()) {
      const main = (await visitor.open(address(id))).getByRole('main');
      await expect(fieldValue(main, labels.role), id).toHaveText(data.role);
      const org = data.orgVisibility === 'named' ? data.org : data.orgDescriptor;
      await expect(fieldValue(main, labels.org), id).toHaveText(org ?? '');
      const period = fieldValue(main, labels.period);
      await expect(period, id).toContainText(data.period.start);
      await expect(period, id).toContainText(data.period.end ?? labels.ongoing);
      if (data.stack.length === 0) {
        await expect(fieldValue(main, labels.stack), id).toHaveCount(0);
      }
      for (const item of data.stack) {
        await expect(fieldValue(main, labels.stack), id).toContainText(item);
      }
    }
  },
);

Then(
  "each page lists the entry's outcomes and links under headings from site.yml, when it has any",
  async ({ visitor }) => {
    for (const { id, data } of workEntries()) {
      const main = (await visitor.open(address(id))).getByRole('main');
      const outcomes = main.getByRole('region', { name: labels.outcomes, exact: true });
      const links = main.getByRole('region', { name: labels.links, exact: true });
      await expect(outcomes, id).toHaveCount(data.outcomes.length > 0 ? 1 : 0);
      await expect(links, id).toHaveCount(data.links.length > 0 ? 1 : 0);
      if (data.outcomes.length > 0) {
        await expect(outcomes.getByRole('listitem'), id).toHaveText(data.outcomes);
      }
      const shown = await links.getByRole('link').all();
      expect(shown.length, id).toBe(data.links.length);
      for (const [i, link] of data.links.entries()) {
        await expect(shown[i] as Locator, id).toHaveText(link.label);
        await expect(shown[i] as Locator, id).toHaveAttribute('href', link.url);
      }
    }
  },
);
