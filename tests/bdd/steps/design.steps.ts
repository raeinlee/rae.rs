// Steps for features/site/design.feature (R-NFR-03, R-NFR-04, R-NFR-09, R-NFR-10). Expected
// colours come from the stylesheet that defines the tokens, src/styles/tokens.css, and contrast
// is measured with the same WCAG formula the unit tests use. No copy is asserted (§2.3).

import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { contrastRatio } from '../../../src/lib/design/contrast.ts';
import { readThemes, type Theme } from '../../../src/lib/design/tokens.ts';
import { allowForPages, Given, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

const everyPage = () => [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];

/** A computed CSS colour, `rgb(r, g, b)` or opaque `rgba(…)`, as `#rrggbb`. */
function hex(css: string): string {
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(css.trim());
  if (!match || (match[4] !== undefined && Number(match[4]) !== 1)) {
    throw new Error(`"${css}" is not an opaque rgb() colour`);
  }
  return `#${match
    .slice(1, 4)
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('')}`;
}

// --- Fonts (R-NFR-03) ---

interface LoadedFont {
  url: string;
  fromSite: boolean;
  woff2: boolean;
}
interface DeclaredFont {
  family: string;
  files: string[];
}

const loadedFonts: LoadedFont[] = [];
const declaredFonts: DeclaredFont[] = [];
let origin = '';

/** Every @font-face rule in the page's stylesheets that names font files, with those files. */
function declared(page: Page): Promise<DeclaredFont[]> {
  return page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule)
      .map((rule) => ({
        family: rule.style.getPropertyValue('font-family').replace(/^["']|["']$/g, ''),
        files: [...rule.style.getPropertyValue('src').matchAll(/url\(\s*["']?([^"')]+)/g)].map(
          (m) => new URL(m[1] ?? '', document.baseURI).href,
        ),
      }))
      .filter((face) => face.files.length > 0),
  );
}

When(
  'I open every page of the site, and an address it does not serve, and note its fonts',
  async ({ visitor, $testInfo }) => {
    loadedFonts.length = 0;
    declaredFonts.length = 0;
    const pages = everyPage();
    allowForPages($testInfo, pages.length);
    for (const url of pages) {
      const page = await visitor.open(url);
      origin = new URL(page.url()).origin;
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForLoadState('load');
      for (const response of visitor.loaded) {
        if (response.request().resourceType() !== 'font') continue;
        const body = await response.body();
        loadedFonts.push({
          url: response.url(),
          fromSite: new URL(response.url()).origin === origin,
          woff2: body.subarray(0, 4).toString('latin1') === 'wOF2',
        });
      }
      declaredFonts.push(...(await declared(page)));
    }
  },
);

Then('the pages loaded at least one font', () => {
  expect(loadedFonts.length).toBeGreaterThan(0);
});

Then('every font the pages loaded came from the site itself', () => {
  expect(loadedFonts.filter((f) => !f.fromSite).map((f) => f.url)).toEqual([]);
});

Then('every font the pages loaded is a WOFF2 file', () => {
  expect(loadedFonts.filter((f) => !f.woff2).map((f) => f.url)).toEqual([]);
});

Then('every font file the pages declare is a WOFF2 file from the site itself', () => {
  expect(declaredFonts.length).toBeGreaterThan(0);
  const files = declaredFonts.flatMap((face) => face.files);
  const wrong = files.filter((f) => new URL(f).origin !== origin || !f.endsWith('.woff2'));
  expect(wrong).toEqual([]);
});

Then(
  'the font files the pages declare belong to at most {int} families',
  ({ $testInfo: _info }, most: number) => {
    expect(declaredFonts.length).toBeGreaterThan(0);
    const families = new Set(declaredFonts.map((face) => face.family));
    expect([...families].length, [...families].join(', ')).toBeLessThanOrEqual(most);
  },
);

// --- Themes (R-NFR-10) ---

const themes = readThemes(readFileSync('src/styles/tokens.css', 'utf8'));
let scheme: Theme = 'light';
/** The background and main text colour of each page, by address. */
const colours = new Map<string, { bg: string; fg: string }>();

Given('my device prefers a {word} color scheme', ({ visitor }, preferred: string) => {
  if (preferred !== 'light' && preferred !== 'dark') throw new Error(`No ${preferred} scheme.`);
  scheme = preferred;
  visitor.colorScheme = preferred;
});

When(
  'I open every page of the site, and an address it does not serve, and note its colors',
  async ({ visitor }) => {
    colours.clear();
    for (const url of everyPage()) {
      const page = await visitor.open(url, { reuse: true });
      const [bg, fg] = await page.evaluate(() => [
        getComputedStyle(document.documentElement).backgroundColor,
        getComputedStyle(document.querySelector('main') ?? document.body).color,
      ]);
      colours.set(url, { bg: hex(bg ?? ''), fg: hex(fg ?? '') });
    }
  },
);

Then(
  "every page has the {word} theme's background and text colors",
  ({ $testInfo: _info }, theme: string) => {
    expect(theme).toBe(scheme);
    expect(colours.size).toBeGreaterThan(1);
    const { bg, fg } = themes[scheme];
    const wrong = [...colours].filter(([, c]) => c.bg !== bg || c.fg !== fg);
    expect(wrong.map(([url, c]) => `${url}: ${c.bg} / ${c.fg}`)).toEqual([]);
  },
);

Then(
  'on every page the text contrasts with the background by at least {float} to 1',
  ({ $testInfo: _info }, least: number) => {
    expect(colours.size).toBeGreaterThan(1);
    const low = [...colours].filter(([, c]) => contrastRatio(c.bg, c.fg) < least);
    expect(low.map(([url]) => url)).toEqual([]);
  },
);

// --- Keyboard focus (R-NFR-04) ---

interface Focused {
  /** The focused element's place among the page's focusable elements; -1 when it isn't one. */
  index: number;
  /** Not a control, but a box whose contents scroll, which browsers also let Tab reach. */
  scroller: boolean;
  outline: string;
  outlineWidth: number;
  outlineColour: string;
  bg: string;
}

/** Per page: how many elements a keyboard can reach, and what each Tab press focused. */
const walks = new Map<string, { reachable: number; focused: Focused[] }>();

/** No page of the site has this many stops: a walk this long is stuck. */
const MOST_STOPS = 200;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** How many visible elements on the page take keyboard focus. */
function reachable(page: Page): Promise<number> {
  return page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length > 0)
        .length,
    FOCUSABLE,
  );
}

/** The element that has focus: its place in page order and its computed outline. */
function focused(page: Page): Promise<Focused> {
  return page.evaluate((selector) => {
    const all = [...document.querySelectorAll(selector)].filter(
      (el) => el.getClientRects().length > 0,
    );
    const active = document.activeElement ?? document.body;
    const style = getComputedStyle(active);
    const index = all.indexOf(active);
    // Whether it overflows isn't asked: Chromium stops at one that does by a fraction of a pixel.
    const scrolls = /auto|scroll/.test(style.overflowX);
    return {
      index,
      scroller: index === -1 && scrolls,
      outline: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColour: style.outlineColor,
      bg: getComputedStyle(document.documentElement).backgroundColor,
    };
  }, FOCUSABLE);
}

/** The stops that should be links and controls: all but the boxes that scroll. */
const controls = (steps: Focused[]) => steps.filter((step) => !step.scroller);

When(
  'I press Tab through every page of the site, and an address it does not serve',
  async ({ visitor, browserName }) => {
    // Safari moves focus to links with Option+Tab; plain Tab skips them on macOS.
    const key = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    walks.clear();
    for (const url of everyPage()) {
      const page = await visitor.open(url, { reuse: true });
      const count = await reachable(page);
      const steps: Focused[] = [];
      while (controls(steps).length < count && steps.length < MOST_STOPS) {
        await page.keyboard.press(key);
        steps.push(await focused(page));
      }
      walks.set(url, { reachable: count, focused: steps });
    }
  },
);

Then('focus reaches every link and control on each page, in page order', () => {
  expect(walks.size).toBeGreaterThan(1);
  expect([...walks.values()].every((w) => w.reachable > 0)).toBe(true);
  const wrong = [...walks].filter(
    ([, w]) =>
      controls(w.focused)
        .map((f) => f.index)
        .join() !== [...Array(w.reachable).keys()].join(),
  );
  expect(
    wrong.map(
      ([url, w]) =>
        `${url}: ${controls(w.focused)
          .map((f) => f.index)
          .join()}`,
    ),
  ).toEqual([]);
});

const eachFocus = () => [...walks].flatMap(([url, w]) => w.focused.map((f) => ({ url, ...f })));

Then('every element that has focus shows a focus outline', () => {
  expect(eachFocus().length).toBeGreaterThan(0);
  const hidden = eachFocus().filter((f) => f.outline === 'none' || !(f.outlineWidth >= 1));
  expect(hidden.map((f) => `${f.url} #${f.index}: ${f.outline} ${f.outlineWidth}px`)).toEqual([]);
});

Then(
  'every focus outline contrasts with the background by at least {float} to 1',
  ({ $testInfo: _info }, least: number) => {
    expect(eachFocus().length).toBeGreaterThan(0);
    const low = eachFocus().filter((f) => contrastRatio(hex(f.outlineColour), hex(f.bg)) < least);
    expect(low.map((f) => `${f.url} #${f.index}: ${f.outlineColour}`)).toEqual([]);
  },
);

// --- Every engine (R-NFR-09) ---

/** Per page: whether its main landmark is visible, and its top heading's text. */
const shown = new Map<string, { main: boolean; heading: string }>();

When(
  'I open every page of the site, and an address it does not serve, and note what it shows',
  async ({ visitor }) => {
    shown.clear();
    for (const url of everyPage()) {
      const page = await visitor.open(url, { reuse: true });
      const main = page.getByRole('main');
      const heading = main.getByRole('heading', { level: 1 });
      shown.set(url, {
        main: await main.isVisible(),
        heading: (await heading.isVisible()) ? ((await heading.textContent()) ?? '').trim() : '',
      });
    }
  },
);

Then('every page shows its main content with a heading that is not empty', () => {
  expect(shown.size).toBeGreaterThan(1);
  const missing = [...shown].filter(([, s]) => !s.main || s.heading === '');
  expect(missing.map(([url]) => url)).toEqual([]);
});
