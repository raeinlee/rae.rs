// Steps for features/content/mock-content.feature (R-CNT-10). Expected copy comes from the
// site.yml files themselves (§2.3), never from the steps. The production scenarios build the
// sample site under tests/fixtures/ in a clean copy (site-build.ts).

import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { COLLECTIONS, hasRealEntries } from '../../../src/lib/content/collections.ts';
import { loadSite, SITE_FILE } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import {
  copyDir,
  finishedBuild,
  frontmatter,
  runBuild,
  SAMPLE_SITE,
  SCENARIO_CONTENT,
  useSampleSite,
  writeEntry,
} from './site-build.ts';

const REPO_CONTENT = 'src/content';

/** The copy a build of the given content folder uses, with the build's own variables. */
const copyOf = (cwd: string, root: string) =>
  loadSite({ CONTENT_ROOT: root, SITE_ENV: 'production' }, cwd);

Given('the site has no real copy or content', () => {
  const root = process.cwd();
  expect(existsSync(join(root, REPO_CONTENT, SITE_FILE))).toBe(false);
  const url = new URL(`${REPO_CONTENT}/`, `file://${root}/`);
  for (const collection of COLLECTIONS) expect(hasRealEntries(url, collection)).toBe(false);
});

Then('the main content shows the mock home page heading', async ({ visitor }) => {
  const mock = loadSite();
  expect(mock.mock).toBe(true);
  const main = visitor.page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(mock.home.heading);
});

Then('the footer shows the mock-content marker', async ({ visitor }) => {
  const { footer } = loadSite();
  await expect(visitor.page.getByRole('contentinfo')).toContainText(footer.mockMarker);
});

Given('a copy of the sample site', () => {
  useSampleSite();
});

Given('a copy of the sample site without its site.yml', () => {
  rmSync(join(useSampleSite(), SITE_FILE));
});

Given('a copy of the sample site with a post marked as mock', () => {
  useSampleSite();
  writeEntry(
    'posts',
    'marked-as-mock.md',
    frontmatter([
      'mock: true',
      'title: "Scenario post"',
      'summary: "A post marked as mock."',
      'date: 2026-01-01',
    ]),
  );
});

When('the site is built for production from that content folder', () => runBuild(true));

Then("the error names the content folder's site.yml", () => {
  const { output } = finishedBuild();
  expect(output).toContain(`${SCENARIO_CONTENT}/${SITE_FILE}`);
});

/** Every page the build wrote, as HTML. */
function builtPages(): string[] {
  const dist = join(copyDir(), 'dist');
  return readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => readFileSync(join(dist, file), 'utf8'));
}

Then("the built home page shows the sample site's heading", async ({ page }) => {
  const sample = copyOf(process.cwd(), SAMPLE_SITE);
  await page.setContent(readFileSync(join(copyDir(), 'dist', 'index.html'), 'utf8'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(sample.home.heading);
});

Then('no built page shows a mock-content marker', async ({ page }) => {
  const markers = [
    copyOf(process.cwd(), SAMPLE_SITE).footer.mockMarker,
    loadSite().footer.mockMarker,
  ];
  const pages = builtPages();
  expect(pages.length).toBeGreaterThan(0);
  for (const html of pages) {
    await page.setContent(html);
    for (const marker of markers) await expect(page.getByText(marker)).toHaveCount(0);
  }
});

