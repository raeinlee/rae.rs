// Steps for features/content/mock-marker.feature (R-CNT-10, whitepaper §6.1): the marker on the
// served pages, with their styles. Its words come from the mock site.yml (§2.3).

import { expect, type Page } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { contrastRatio } from '../../../src/lib/design/contrast.ts';
import { allowForPages, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

/** WCAG 2.2 AA for text of this size (R-NFR-04). */
const READABLE = 4.5;

interface Seen {
  markers: number;
  /** How much of the marker's box is inside the window, from 0 to 1. */
  onScreen: number;
  /** The points across the marker where the topmost element is not the marker. */
  covered: number;
  /** The product of the opacity of the marker and everything around it. */
  opacity: number;
  /** Something around it clips, masks or filters it. */
  altered: string[];
  fontSize: number;
  color: string;
  background: string;
}

const seen = new Map<string, Seen>();

async function lookAtMarker(page: Page, words: string): Promise<Seen> {
  const marker = page.getByRole('contentinfo').getByText(words, { exact: true });
  const markers = await marker.count();
  expect(markers, `${page.url()}: markers`).toBe(1);
  await marker.scrollIntoViewIfNeeded();
  const look = await marker.evaluate((el) => {
    const chain: Element[] = [];
    for (let at: Element | null = el; at; at = at.parentElement) chain.push(at);
    const styles = chain.map((at) => getComputedStyle(at));
    const box = el.getBoundingClientRect();
    const shown = (from: number, to: number, end: number) =>
      Math.max(0, Math.min(to, end) - Math.max(from, 0));
    const width = shown(box.left, box.right, innerWidth);
    const height = shown(box.top, box.bottom, innerHeight);
    const points = [0.1, 0.3, 0.5, 0.7, 0.9].map((part) =>
      document.elementFromPoint(box.left + box.width * part, box.top + box.height / 2),
    );
    const hex = (color: string) =>
      `#${(color.match(/[\d.]+/g) ?? []).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
    const painted = styles.find(
      (style) => !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor),
    );
    return {
      onScreen: (width * height) / (box.width * box.height),
      covered: points.filter((top) => top !== el).length,
      opacity: styles.reduce((all, style) => all * Number(style.opacity), 1),
      altered: styles.flatMap((style) =>
        [style.clipPath, style.maskImage, style.filter].filter((value) => value !== 'none'),
      ),
      fontSize: Number.parseFloat(getComputedStyle(el).fontSize),
      color: hex(getComputedStyle(el).color),
      background: hex(painted?.backgroundColor ?? ''),
    };
  });
  await expect(marker).toBeVisible();
  return { markers, ...look };
}

When(
  'I open every page of the site, and an address it does not serve, and scroll to its mock-content marker',
  async ({ visitor, $testInfo }) => {
    seen.clear();
    const { mockMarker } = loadSite().footer;
    const urls = [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];
    allowForPages($testInfo, urls.length);
    for (const url of urls) {
      seen.set(url, await lookAtMarker(await visitor.open(url, { reuse: true }), mockMarker));
    }
  },
);

Then(
  "on every page the marker is on screen, uncovered, and as readable as the page's text must be",
  () => {
    expect(seen.size).toBeGreaterThan(2);
    for (const [url, look] of seen) {
      expect(look.onScreen, `${url}: part on screen`).toBeGreaterThan(0.99);
      expect(look.covered, `${url}: points covered`).toBe(0);
      expect(look.opacity, `${url}: opacity`).toBe(1);
      expect(look.altered, `${url}: clipped, masked or filtered`).toEqual([]);
      expect(look.fontSize, `${url}: text size in px`).toBeGreaterThanOrEqual(12);
      expect(
        contrastRatio(look.color, look.background),
        `${url}: ${look.color} on ${look.background}`,
      ).toBeGreaterThanOrEqual(READABLE);
    }
  },
);
