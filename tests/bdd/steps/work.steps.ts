// Steps for features/site/work.feature (R-CNT-02). The expected entries come from the work folder
// the served build read, the labels from site.yml (§2.3). The order is checked pair by pair
// against the rule itself, not against the site's sorting code.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Locator } from '@playwright/test';
import { parse } from 'yaml';
import * as content from '../../../src/lib/content/collections.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Then, type Visitor, When } from './fixtures.ts';

type Work = ReturnType<typeof content.workSchema.parse>;

const { work: labels } = loadSite();
const address = (id: string) => `/work/${id}/`;

/** The served build's work entries: the owner's, or the mock ones when there are none. */
export function workEntries(): { id: string; data: Work }[] {
  const [env, cwd] = [process.env, process.cwd()];
  const folder = content.collectionSource('work', env, cwd) === 'mock' ? '_mock/work/' : 'work/';
  const dir = fileURLToPath(new URL(folder, content.contentRoot(env, cwd)));
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => content.EXTENSIONS.work.some((ext) => file.endsWith(`.${ext}`)))
    .map((file) => {
      const yaml = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(`${dir}/${file}`, 'utf8'));
      return { id: content.entryId(file), data: content.workSchema.parse(parse(yaml?.[1] ?? '')) };
    });
}

When('I open the work list', async ({ visitor }) => {
  await visitor.open('/work/');
});

/** The list's links in page order: where each goes and what it says. */
const listedLinks = async (main: Locator) =>
  Promise.all(
    (await main.getByRole('listitem').getByRole('link').all()).map(async (link) => ({
      href: (await link.getAttribute('href')) ?? '',
      name: (await link.textContent())?.trim() ?? '',
    })),
  );

Then(
  "it links once to the page of every work entry, named by the entry's title",
  async ({ visitor }) => {
    const entries = workEntries();
    expect(entries.length).toBeGreaterThan(1);
    const links = await listedLinks(visitor.page.getByRole('main'));
    const expected = entries.map((e) => ({ href: address(e.id), name: e.data.title }));
    const byHref = (a: { href: string }, b: { href: string }) => a.href.localeCompare(b.href);
    expect(links.sort(byHref)).toEqual(expected.sort(byHref));
  },
);

/** A running period (no end) is the newest. */
const endOf = (data: Work) => data.period.end ?? '9999-12';

/** True when `a` may come before `b`: featured first, then the newest period first. */
const comesFirst = (a: Work, b: Work) =>
  a.featured !== b.featured
    ? a.featured
    : endOf(a) !== endOf(b)
      ? endOf(a) > endOf(b)
      : a.period.start >= b.period.start;

Then('the entries come featured first, then the newest period first', async ({ visitor }) => {
  const entries = new Map(workEntries().map((e) => [address(e.id), e.data]));
  const shown = (await listedLinks(visitor.page.getByRole('main'))).map((l) => l.href);
  const wrong = shown.slice(1).flatMap((hrefB, i) => {
    const [a, b] = [entries.get(shown[i] ?? ''), entries.get(hrefB)];
    if (!a || !b) return [`${hrefB} is not a work entry`];
    return comesFirst(a, b) ? [] : [`${shown[i]} before ${hrefB}`];
  });
  expect(wrong).toEqual([]);
});

When('I open the page of every work entry', () => {
  expect(workEntries().length).toBeGreaterThan(0);
});

/** What the page gives under the label `term` in its description list. */
const fieldValue = (main: Locator, term: string) =>
  main
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${RegExp.escape(term)}\\s*$`) })
    .locator('xpath=following-sibling::dd[1]');

/** Opens each work entry's page and runs `check` on its main content. */
async function eachPage(
  visitor: Visitor,
  check: (main: Locator, data: Work, id: string) => Promise<void>,
) {
  for (const { id, data } of workEntries()) {
    await check((await visitor.open(address(id), { reuse: true })).getByRole('main'), data, id);
  }
}

Then("each page's main heading is the entry's title", ({ visitor }) =>
  eachPage(visitor, async (main, data) => {
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(data.title);
  }),
);

Then(
  "each page shows the entry's role, organisation or descriptor, period and stack, labelled from site.yml",
  ({ visitor }) =>
    eachPage(visitor, async (main, data, id) => {
      await expect(fieldValue(main, labels.role), id).toHaveText(data.role);
      const org = data.orgVisibility === 'named' ? data.org : (data.orgDescriptor ?? '');
      await expect(fieldValue(main, labels.org), id).toHaveText(org);
      const period = fieldValue(main, labels.period);
      await expect(period, id).toContainText(data.period.start);
      await expect(period, id).toContainText(data.period.end ?? labels.ongoing);
      const stack = fieldValue(main, labels.stack);
      await expect(stack, id).toHaveCount(data.stack.length > 0 ? 1 : 0);
      for (const item of data.stack) await expect(stack, id).toContainText(item);
    }),
);

Then(
  "each page lists the entry's outcomes and links under headings from site.yml, when it has any",
  ({ visitor }) =>
    eachPage(visitor, async (main, data, id) => {
      const region = (name: string) => main.getByRole('region', { name, exact: true });
      const [outcomes, links] = [region(labels.outcomes), region(labels.links)];
      await expect(outcomes, id).toHaveCount(data.outcomes.length > 0 ? 1 : 0);
      await expect(links, id).toHaveCount(data.links.length > 0 ? 1 : 0);
      if (data.outcomes.length > 0) {
        await expect(outcomes.getByRole('listitem'), id).toHaveText(data.outcomes);
      }
      const shown = await listedLinks(links);
      expect(shown, id).toEqual(data.links.map((l) => ({ href: l.url, name: l.label })));
    }),
);
