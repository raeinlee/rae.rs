// Steps for features/content/empty-states.feature (R-CNT-11). The sample site is copied into a
// temporary copy of the repository with its posts, work and log folders left empty, and built
// for production (site-build.ts). Expected copy comes from that copy's own site.yml (§2.3).

import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { COLLECTIONS } from '../../../src/lib/content/collections.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, type Visitor } from './fixtures.ts';
import { copyDir, state, useSampleSite } from './site-build.ts';

Given('a copy of the sample site with no posts, work or log entries', () => {
  const dir = useSampleSite();
  for (const collection of COLLECTIONS) {
    rmSync(join(dir, collection), { recursive: true, force: true });
    mkdirSync(join(dir, collection));
  }
});

const builtCopy = () =>
  loadSite({ CONTENT_ROOT: state.contentRoot, SITE_ENV: 'production' }, copyDir());

/** Opens an address of the scenario's own build. */
function openBuilt(visitor: Visitor, url: string) {
  visitor.servedFrom = join(copyDir(), 'dist');
  return visitor.open(url, { reuse: true });
}

Then(
  'the home page and the posts list show the "no posts yet" line from the site copy',
  async ({ visitor }) => {
    const { posts, homeSections } = builtCopy();
    const home = (await openBuilt(visitor, '/')).getByRole('main');
    const latest = home.getByRole('region', { name: homeSections.postsHeading, exact: true });
    await expect(latest).toContainText(posts.empty);
    await expect(latest.getByRole('listitem')).toHaveCount(0);
    const list = (await openBuilt(visitor, '/posts/')).getByRole('main');
    await expect(list).toContainText(posts.empty);
    await expect(list.getByRole('listitem')).toHaveCount(0);
  },
);

Then(
  'the home page has no work section, and the about page has no log section',
  async ({ visitor }) => {
    const { homeSections, about } = builtCopy();
    const home = (await openBuilt(visitor, '/')).getByRole('main');
    await expect(home.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await expect(home.getByText(homeSections.workHeading, { exact: true })).toHaveCount(0);
    const aboutPage = (await openBuilt(visitor, '/about/')).getByRole('main');
    await expect(aboutPage).toContainText(about.bio);
    await expect(aboutPage.getByText(about.logHeading, { exact: true })).toHaveCount(0);
  },
);

Then(
  'no page links the posts or the work, and every page links the about page',
  async ({ visitor }) => {
    const { nav } = builtCopy();
    const pages = pageRoutes(join(copyDir(), 'dist'));
    expect(pages.length).toBeGreaterThan(1);
    const wrong: string[] = [];
    for (const { url } of pages) {
      const page = await openBuilt(visitor, url);
      const links = await page
        .locator('a[href]')
        .evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));
      for (const href of links.filter((h) => /^\/(posts|work)(\/|$)/.test(h))) {
        wrong.push(`${url} links ${href}`);
      }
      const about = page.getByRole('navigation', { name: nav.label }).getByRole('link', {
        name: nav.about,
        exact: true,
      });
      if ((await about.count()) !== 1 || (await about.getAttribute('href')) !== '/about/') {
        wrong.push(`${url} has no navigation link to /about/`);
      }
    }
    expect(wrong).toEqual([]);
  },
);
