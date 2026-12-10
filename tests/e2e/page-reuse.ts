// The page a browser check of G-A11Y or G-NOJS opens its address in. Playwright's `page`
// fixture makes a new context and page for every test; making a page costs a browser far more
// than taking one it has to a new address (PR #63: Chromium 51 against 9 ms, Firefox 248 against
// 16 ms, WebKit 200 against 17 ms). So each worker keeps one page for each set of context
// settings, and a check with other settings gets a context of its own.
//
// What could carry from one check to the next is controlled:
// - Settings: a context is made with the check's settings, and only a check with the same
//   settings shares it.
// - Viewport: put back to the settings (or the size the page was made with) before every check.
// - HTTP cache: off, by a route for every request, so every file comes from the server.
// - The document: every check navigates, so DOM, scripts, focus and scroll start over. The site
//   sets no cookie and keeps no storage.
// A test that fails ends its worker (Playwright), and the worker's contexts with it.
//
// Not for G-VIS: a reused Chromium page sometimes draws fallback CJK glyphs a few pixels
// differently from a new one, so its screenshots would not stay identical to the baselines.

import { type Browser, test as base, type Page } from '@playwright/test';

/** The context settings a check runs with. Anything not given comes from the project. */
export interface PageSettings {
  viewport?: { width: number; height: number };
  colorScheme?: 'light' | 'dark';
  reducedMotion?: 'reduce' | 'no-preference';
  javaScriptEnabled?: boolean;
}

interface Held {
  close: () => Promise<void>;
  page: Page;
  /** The viewport the page must have at the start of every check. */
  viewport: { width: number; height: number } | null;
}

const sameSize = (a: Held['viewport'], b: Held['viewport']) =>
  a?.width === b?.width && a?.height === b?.height;

/** One page per set of settings, for the checks one worker runs. */
export class CheckPages {
  readonly #browser: Pick<Browser, 'newContext'>;
  readonly #held = new Map<string, Held>();

  constructor(browser: Pick<Browser, 'newContext'>) {
    this.#browser = browser;
  }

  /**
   * The page for these settings, with the viewport they give. The caller navigates it: a new
   * document for every check.
   */
  async open(settings: PageSettings): Promise<Page> {
    const key = JSON.stringify([
      settings.viewport?.width,
      settings.viewport?.height,
      settings.colorScheme,
      settings.reducedMotion,
      settings.javaScriptEnabled,
    ]);
    let held = this.#held.get(key);
    if (held?.page.isClosed()) {
      await held.close();
      held = undefined;
    }
    if (!held) {
      held = await this.#make(settings);
      this.#held.set(key, held);
    }
    if (!sameSize(held.page.viewportSize(), held.viewport) && held.viewport) {
      await held.page.setViewportSize(held.viewport);
    }
    return held.page;
  }

  /**
   * A new context with the settings given; Playwright adds the project's own options (device,
   * locale, base URL) to a context made during a test.
   */
  async #make(settings: PageSettings): Promise<Held> {
    const context = await this.#browser.newContext({ ...settings });
    // Routing every request turns the context's HTTP cache off (PR #63).
    await context.route('**/*', (route) => route.fallback());
    const page = await context.newPage();
    return { close: () => context.close(), page, viewport: page.viewportSize() };
  }

  /** Closes every context. */
  async close(): Promise<void> {
    const held = [...this.#held.values()];
    this.#held.clear();
    await Promise.all(held.map((h) => h.close()));
  }
}

/** Playwright's test, with `checkPages`: the worker's pages for its checks. */
export const test = base.extend<object, { checkPages: CheckPages }>({
  checkPages: [
    async ({ browser }, use) => {
      const pages = new CheckPages(browser);
      await use(pages);
      await pages.close();
    },
    { scope: 'worker' },
  ],
});
