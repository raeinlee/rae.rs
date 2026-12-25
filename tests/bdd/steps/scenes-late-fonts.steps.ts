// Steps for features/ascii/scenes-late-fonts.feature (R-NFR-01, ADR-0130). The sample site's words
// are in Latin letters only. The mock home page's other alphabets hid the fault there in WebKit.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Route } from '@playwright/test';
import { parse, stringify } from 'yaml';
import { SITE_FILE } from '../../../src/lib/content/site.ts';
import { Given, Then, type Visitor, When } from './fixtures.ts';
import { copyDir, finishedBuild, runBuild, useSampleSite } from './site-build.ts';

const SCENE_PAGES = ['/', '/about/', '/404.html'];
/** Far longer than any browser needs to draw a page it is willing to draw. */
const PATIENCE_MS = 5_000;

Given('a sample site with captions for all three scenes', ({ visitor }) => {
  const file = join(useSampleSite(), SITE_FILE);
  const site = parse(readFileSync(file, 'utf8'));
  const copy = { caption: 'Sample scene', description: 'A sample drawing in characters.' };
  site.home.torus = copy;
  site.about.globe = copy;
  site.notFound.field = copy;
  writeFileSync(file, stringify(site));
  runBuild(true);
  const { status, output } = finishedBuild();
  expect(status, output).toBe(0);
  visitor.servedFrom = join(copyDir(), 'dist');
});

/** What each page did while its fonts were held back, by address. */
const pages = new Map<string, { scenes: number; heldFonts: number; drawn: boolean }>();

async function openWithoutFonts(visitor: Visitor, url: string): Promise<void> {
  const held: Route[] = [];
  const page = await visitor.open(url, {
    waitUntil: 'domcontentloaded',
    prepare: (context) =>
      context.route('**/*', (route) => {
        if (route.request().resourceType() !== 'font') return route.fallback();
        held.push(route);
        return Promise.resolve();
      }),
  });
  // A browser that draws nothing runs no animation frame, but its timers still run.
  const drawn = await page.evaluate(
    (patience) =>
      new Promise<boolean>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
        setTimeout(() => done(false), patience);
      }),
    PATIENCE_MS,
  );
  const scenes = await page.locator('main figure[data-island]').count();
  pages.set(url, { scenes, heldFonts: held.length, drawn });
  await Promise.all(held.map((route) => route.abort()));
}

When('I open each page with a scene, with its fonts held back', async ({ visitor }) => {
  pages.clear();
  for (const url of SCENE_PAGES) await openWithoutFonts(visitor, url);
});

Then('the browser drew each page while its fonts were still missing', () => {
  expect([...pages.keys()]).toEqual(SCENE_PAGES);
  for (const [url, { scenes, heldFonts, drawn }] of pages) {
    expect(scenes, `${url}: scenes`).toBe(1);
    expect(heldFonts, `${url}: fonts held back`).toBeGreaterThan(0);
    expect(drawn, `${url}: drawn without its fonts`).toBe(true);
  }
});
