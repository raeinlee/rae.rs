import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { parse, stringify } from 'yaml';
import { renderFrame } from '../../../src/lib/ascii/engine.ts';
import { torus } from '../../../src/lib/ascii/torus.ts';
import { loadSite, SITE_FILE } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { copyDir, finishedBuild, SCENARIO_CONTENT, useSampleSite } from './site-build.ts';

Given('a copy of the sample site with a home torus caption and description', () => {
  const file = join(useSampleSite(), SITE_FILE);
  const site = parse(readFileSync(file, 'utf8'));
  site.home.torus = {
    caption: 'Sample · y² = x³ + 7 over ℂ',
    description: 'A tilted ring drawn with shaded characters.',
  };
  writeFileSync(file, stringify(site));
});

When('I open that sample home page', async ({ visitor }) => {
  const build = finishedBuild();
  expect(build.status, build.output).toBe(0);
  visitor.servedFrom = join(copyDir(), 'dist');
  visitor.width = 375;
  await visitor.open('/');
});

Then('the page shows the same shaded torus as the first frame', async ({ visitor }) => {
  const pre = visitor.page.locator('main figure pre');
  await expect(pre).toBeVisible();
  const frame = renderFrame(
    torus,
    { pitch: 0.68, yaw: -0.44 },
    { columns: 64, rows: 32, cellAspect: 0.6 },
  );
  expect(await pre.textContent()).toBe(
    frame.map((row) => row.map((cell) => cell.ch).join('')).join('\n'),
  );
  await expect(pre.locator('.muted').first()).toBeAttached();
  await expect(pre.locator('.fg').first()).toBeVisible();
});

Then(
  'the characters are hidden from assistive technology with a description and a visible caption',
  async ({ visitor }) => {
    const scene = loadSite({ SITE_ENV: 'production', CONTENT_ROOT: SCENARIO_CONTENT }, copyDir())
      .home.torus;
    if (!scene) throw new Error('Missing sample scene');
    const figure = visitor.page.locator('main figure');
    await expect(figure.locator('pre')).toHaveAttribute('aria-hidden', 'true');
    await expect(figure.locator('.frame + span')).toHaveText(scene.description);
    await expect(figure.locator('figcaption')).toHaveText(scene.caption);
    await expect(figure.locator('figcaption')).toBeVisible();
  },
);

Then(
  'the frame reserves its shape and leaves the first article in reach on a phone',
  async ({ visitor }) => {
    const page = visitor.page;
    await page.setViewportSize({ width: 375, height: 812 });
    const pre = page.locator('main figure pre');
    await expect(pre).not.toHaveCSS('aspect-ratio', 'auto');
    await expect(page.locator('.post-list a').first()).toBeInViewport();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await pre.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  },
);

Then('the home page has no scene or caption', async ({ visitor }) => {
  await expect(visitor.page.locator('main figure, main pre, main figcaption')).toHaveCount(0);
});
