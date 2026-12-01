// Steps for features/site/not-found-status.feature (R-CNT-02). Expected copy comes from site.yml
// (§2.3, OD-5).

import { expect } from '@playwright/test';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Then, When } from './fixtures.ts';

const site = loadSite();

/** The final status and main heading of each address, after any redirects. */
const answered = new Map<string, { status: number; heading: string }>();

When(
  'I open the not-found page by its own addresses, {string} and {string}',
  async ({ visitor }, first: string, second: string) => {
    answered.clear();
    for (const url of [first, second]) {
      const page = await visitor.open(url);
      const heading = page.getByRole('main').getByRole('heading', { level: 1 });
      answered.set(url, {
        status: visitor.response.status(),
        heading: (await heading.count()) === 1 ? ((await heading.textContent()) ?? '').trim() : '',
      });
    }
  },
);

Then('each answers with status {int}', ({ $testInfo: _info }, status: number) => {
  expect(answered.size).toBe(2);
  expect([...answered].map(([url, a]) => `${url}: ${a.status}`)).toEqual(
    [...answered.keys()].map((url) => `${url}: ${status}`),
  );
});

Then('each shows the not-found heading', () => {
  expect(answered.size).toBe(2);
  for (const [, a] of answered) expect(a.heading).toBe(site.notFound.heading);
});
