// Steps for features/site/narrow-screen.feature (R-NFR-04). The long strings are added to each
// page's own headings and paragraphs in the browser, so the test exercises the site's stylesheet
// without changing any copy (§2.3).

import { expect } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { Given, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

/** Test data, not copy: a 500-character word, and a web address with no break opportunity. */
const LONG_WORD = 'a'.repeat(500);
const LONG_ADDRESS = `https://example.invalid/${'segment-'.repeat(45)}end`;

let width = 0;
/** The width of each page after the strings were added, by address. */
const widths = new Map<string, number>();

Given('a screen {int} pixels wide', ({ visitor }, pixels: number) => {
  width = pixels;
  visitor.width = pixels;
});

When(
  "a very long unbroken word and a very long web address appear in each page's headings and paragraphs",
  async ({ visitor }) => {
    widths.clear();
    for (const url of [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS]) {
      const page = await visitor.open(url, { reuse: true });
      await page.setViewportSize({ width, height: 640 });
      widths.set(
        url,
        await page.evaluate(
          ([word, address]) => {
            for (const el of document.querySelectorAll('main :is(h1, h2, h3, p, li)')) {
              el.append(` ${word} ${address}`);
            }
            return document.documentElement.scrollWidth;
          },
          [LONG_WORD, LONG_ADDRESS],
        ),
      );
    }
  },
);

Then('no page is wider than the screen', () => {
  expect(widths.size).toBeGreaterThan(1);
  const wide = [...widths].filter(([, w]) => w > width).map(([url, w]) => `${url}: ${w} px`);
  expect(wide).toEqual([]);
});
