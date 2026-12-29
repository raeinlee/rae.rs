// Steps for features/site/performance.feature (R-NFR-01, R-NFR-02, R-NFR-07). The pages come from
// dist/ (the routes helper), so a new route is covered as soon as it is built. Lighthouse's scores
// stay with G-LH and the island budgets with G-JS (ADR-0084). No copy is asserted (§2.3).

import { expect, type Page, type Route, type TestInfo } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { allowForPages, Then, UNKNOWN_ADDRESS, type Visitor, When } from './fixtures.ts';
import {
  anyMove,
  type Box,
  headerMoves,
  look,
  onlyRewrapped,
  partLines,
  sameStructure,
  sidewaysMoves,
} from './layout-shift.ts';

const everyPage = () => [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];

/** Lets the browser lay out and paint what it has, twice over. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

// --- No layout shift while a page and its fonts load (R-NFR-01) ---

interface Load {
  /** Font requests held back until the page was shown (late-font loads only). */
  heldFonts: number;
  /** A font arrived after the page was first shown, so the browser swapped it in. */
  lateFont: boolean;
  before: Box[];
  after: Box[];
}

/** The page's boxes when first shown and once it and its fonts have loaded, by address. */
const loads = new Map<string, Load>();

/**
 * Opens a page and notes its boxes when it is first shown and once it and its fonts have loaded.
 * With `holdFonts`, every font request waits until the page has been shown without them.
 */
async function watchLoad(visitor: Visitor, url: string, holdFonts: boolean): Promise<Load> {
  const held: Route[] = [];
  let release = !holdFonts;
  const page = await visitor.open(url, {
    waitUntil: 'domcontentloaded',
    prepare: (context) =>
      context.route('**/*', (route) => {
        if (release || route.request().resourceType() !== 'font') return route.fallback();
        held.push(route);
        return Promise.resolve();
      }),
  });
  await settle(page);
  const shown = await look(page);
  release = true;
  await Promise.all(held.map((route) => route.fallback()));
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
  const loaded = await look(page);
  return {
    heldFonts: held.length,
    lateFont: loaded.fontsLoaded > shown.fontsLoaded,
    before: shown.boxes,
    after: loaded.boxes,
  };
}

async function watchEveryPage(visitor: Visitor, holdFonts: boolean, testInfo: TestInfo) {
  loads.clear();
  const pages = everyPage();
  allowForPages(testInfo, pages.length);
  for (const url of pages) loads.set(url, await watchLoad(visitor, url, holdFonts));
}

/**
 * Every page's structure is unchanged, and `check` finds nothing on any page. With `which`, only
 * the pages it picks are checked.
 */
function expectOnEveryPage(
  check: (before: Box[], after: Box[]) => string[],
  which: (load: Load) => boolean = () => true,
): void {
  expect(loads.size).toBeGreaterThan(2);
  const picked = [...loads].filter(([, load]) => which(load));
  const wrong = picked.flatMap(([url, { before, after }]) => {
    const changed = sameStructure(before, after);
    return (changed.length > 0 ? changed : check(before, after))
      .slice(0, 3)
      .map((what) => `${url}: ${what}`);
  });
  expect(wrong).toEqual([]);
}

When(
  'I open every page of the site, and an address it does not serve, and watch it while it and its fonts load',
  ({ visitor, $testInfo }) => watchEveryPage(visitor, false, $testInfo),
);

When(
  'I open every page of the site, and an address it does not serve, with its fonts held back until it is shown',
  ({ visitor, $testInfo }) => watchEveryPage(visitor, true, $testInfo),
);

Then('on every page whose fonts all arrived before it was shown, nothing moved', () =>
  expectOnEveryPage(anyMove, (load) => !load.lateFont),
);

Then('on every page with a font that arrived after it was shown, only prose re-wrapped', () =>
  expectOnEveryPage(onlyRewrapped, (load) => load.lateFont),
);

Then('every page was shown before its fonts arrived', () => {
  const none = [...loads].filter(([, load]) => load.heldFonts === 0).map(([url]) => url);
  expect(loads.size).toBeGreaterThan(2);
  expect(none, 'pages that requested no font before they were shown').toEqual([]);
});

Then('the header and navigation of every page stayed exactly where they were', () =>
  expectOnEveryPage(headerMoves),
);

Then('no block on any page moved sideways', () => expectOnEveryPage(sidewaysMoves));

Then('every text block that changed height did so by whole lines', () =>
  expectOnEveryPage(partLines),
);

// --- No script without an island (R-NFR-02) ---

/**
 * The pages R-CNT-02 gives an island. The not-found page is every address the site doesn't serve.
 * A page anywhere else has none, whatever its markup says, so any script on it fails (ADR-0127).
 */
const ISLAND_PAGES = ['/', '/about/', '/404.html', UNKNOWN_ADDRESS, '/verify/', '/search/'];

/** Astro renders a framework island as <astro-island>; the site's own say so with data-island. */
const ISLAND = 'astro-island, [data-island]';

/** The script each page holds or loaded, by address, and whether it has an island. */
const scripts = new Map<string, { island: boolean; scripts: string[] }>();

When(
  'I open every page of the site, and an address it does not serve, and note its scripts',
  async ({ visitor, $testInfo }) => {
    scripts.clear();
    const pages = everyPage();
    allowForPages($testInfo, pages.length);
    for (const url of pages) {
      const page = await visitor.open(url);
      scripts.set(url, {
        island: ISLAND_PAGES.includes(url) && (await page.locator(ISLAND).count()) > 0,
        scripts: await visitor.scripts(),
      });
    }
  },
);

Then('at least one page has no island', () => {
  expect([...scripts.values()].filter((s) => !s.island).length).toBeGreaterThan(0);
});

Then('no page without an island holds a script or loads one', () => {
  const wrong = [...scripts]
    .filter(([, s]) => !s.island)
    .flatMap(([url, s]) => s.scripts.map((script) => `${url}: ${script}`));
  expect(wrong).toEqual([]);
});

// --- No request to another origin (R-NFR-07) ---

/** Requests to another origin, and hints to connect to one, by page. */
const foreign: { requests: string[]; hints: string[]; pages: number } = {
  requests: [],
  hints: [],
  pages: 0,
};

/** Anything with an origin other than the site's; `data:` and `blob:` addresses send nothing. */
const elsewhere = (url: string, origin: string) =>
  !/^(data|blob|about):/i.test(url) && new URL(url, origin).origin !== origin;

/** The addresses of a page's hints to connect to another server ahead of time. */
const HINTS =
  'link:is([rel~="preconnect" i], [rel~="dns-prefetch" i], [rel~="prefetch" i], [rel~="prerender" i])';

/** Opens a page, scrolls to its end, and notes what it sent or hinted at elsewhere. */
async function noteForeign(visitor: Visitor, url: string): Promise<void> {
  const page = await visitor.open(url);
  const origin = new URL(page.url()).origin;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
  await page.waitForLoadState('load');
  const hints = await page
    .locator(HINTS)
    .evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
  const requests = visitor.requested.map((request) => request.url());
  foreign.requests.push(...requests.filter((r) => elsewhere(r, origin)).map((r) => `${url}: ${r}`));
  foreign.hints.push(...hints.filter((h) => elsewhere(h, origin)).map((h) => `${url}: ${h}`));
  foreign.pages += 1;
}

When(
  'I open every page of the site, and an address it does not serve, and scroll to its end',
  async ({ visitor, $testInfo }) => {
    foreign.requests = [];
    foreign.hints = [];
    foreign.pages = 0;
    const pages = everyPage();
    allowForPages($testInfo, pages.length);
    for (const url of pages) await noteForeign(visitor, url);
  },
);

Then('every request the pages sent went to the site itself', () => {
  expect(foreign.pages).toBeGreaterThan(2);
  expect(foreign.requests).toEqual([]);
});

Then('no page asks the browser to connect to another origin ahead of time', () => {
  expect(foreign.hints).toEqual([]);
});
