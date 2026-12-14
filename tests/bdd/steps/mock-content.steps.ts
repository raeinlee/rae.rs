// Steps for features/content/mock-content.feature (R-CNT-10, R-PUB-05). Expected copy comes from
// the site.yml files themselves (§2.3), never from the steps. Every scenario builds the sample
// site under tests/fixtures/ in a clean copy (site-build.ts): for preview, which must read the
// mock tree instead, or for production, which must read the sample site and nothing mock.

import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import { loadSite, SITE_FILE } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { filesWithNames, plainForms, readFiles } from './redaction.steps.ts';
import {
  copyDir,
  finishedBuild,
  frontmatter,
  runBuild,
  SAMPLE_SITE,
  SCENARIO_CONTENT,
  state,
  useSampleSite,
  writeEntry,
} from './site-build.ts';

/** The copy the scenario's production build used, read from that build's own content root. */
const builtCopy = () =>
  loadSite({ CONTENT_ROOT: state.contentRoot, SITE_ENV: 'production' }, copyDir());

/** The copy the scenario's preview build used: the mock copy, read from that build's root. */
const previewCopy = () => loadSite({ CONTENT_ROOT: state.contentRoot }, copyDir());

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
  const sample = builtCopy();
  await page.setContent(readFileSync(join(copyDir(), 'dist', 'index.html'), 'utf8'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(sample.home.heading);
});

Then('no built page shows a mock-content marker', async ({ page }) => {
  const markers = [builtCopy().footer.mockMarker, loadSite().footer.mockMarker];
  const pages = builtPages();
  expect(pages.length).toBeGreaterThan(0);
  for (const html of pages) {
    await page.setContent(html);
    for (const marker of markers) await expect(page.getByText(marker)).toHaveCount(0);
  }
});

Then(
  'the built home page shows the mock home page heading and the mock-content marker',
  async ({ page }) => {
    const mock = previewCopy();
    expect(mock.mock).toBe(true);
    await page.setContent(readFileSync(join(copyDir(), 'dist', 'index.html'), 'utf8'));
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(
      mock.home.heading,
    );
    await expect(page.getByRole('contentinfo')).toContainText(mock.footer.mockMarker);
  },
);

Then('no built file contains the title of a post of the sample site', () => {
  const dir = join(SAMPLE_SITE, 'posts');
  const titles = readdirSync(dir).map((name) => {
    const head = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join(dir, name), 'utf8'))?.[1];
    return String((parse(head ?? '') as { title: unknown }).title);
  });
  expect(titles.length).toBeGreaterThan(0);
  expect(filesWithNames(readFiles(join(copyDir(), 'dist')), titles, plainForms)).toEqual([]);
});
