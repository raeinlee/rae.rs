// The BDD test instance and its "visitor" fixture: a browser page opened with or without
// JavaScript, the response it last got, and every response its loading brought. A scenario that
// built a site of its own points the visitor at that build's folder instead of the served site.

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page, Request, Response, TestInfo } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';

/** No page of the site has this address. */
export const UNKNOWN_ADDRESS = '/no-block-was-ever-mined-at-this-address/';

/**
 * Gives a scenario that opens `pages` pages the time for them, on a slow machine too. Playwright's
 * 30 s for any scenario runs out as the site grows: in Firefox, a page in a context of its own
 * takes about a second in CI.
 */
export const allowForPages = (testInfo: TestInfo, pages: number): void =>
  testInfo.setTimeout(30_000 + pages * 3_000);

/** The file a static build answers a path with: the path itself, or its folder's index.html. */
function builtFile(dist: string, url: string): string | undefined {
  const path = join(dist, decodeURIComponent(new URL(url).pathname));
  const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path;
  return existsSync(file) ? file : undefined;
}

/**
 * How to open an address: when to stop waiting, what to set up before the page loads, and whether
 * it may open in the page and context the last address used.
 */
export interface OpenOptions {
  waitUntil?: 'load' | 'domcontentloaded' | 'commit';
  prepare?: (context: BrowserContext) => Promise<unknown>;
  /**
   * Open the address in the page and browser context the last address used, when the context has
   * the same settings and no step prepared it; otherwise in new ones. The address loads as a new
   * document, and the page gets back the viewport it was made with. Only for steps that read the
   * page itself: a reused context keeps its cookies and connections, so what an address opened
   * this way loaded, requested or answered can't be read (`loaded`, `requested`, `response`,
   * `scripts()` throw). Making a page costs a browser more than making a context (PR #63).
   */
  reuse?: boolean;
}

/** The context the visitor's page opens in, and what they were made with. */
interface OpenContext {
  context: BrowserContext;
  settings: string;
  prepared: boolean;
  viewport: { width: number; height: number } | null;
}

export class Visitor {
  javaScript = true;
  /** The width of the visitor's screen in CSS pixels; the device's own when unset. */
  width: number | undefined;
  /** The color scheme the visitor's device prefers; the browser's default when unset. */
  colorScheme: 'light' | 'dark' | undefined;
  /** Whether the visitor's device asks for less motion; the browser's default when unset. */
  reducedMotion: 'reduce' | 'no-preference' | undefined;
  /** Whether the visitor's device has a touch screen. */
  touch = false;
  /** A scenario's own build (its dist/ folder) to answer requests from, instead of the server. */
  servedFrom: string | undefined;
  #context: OpenContext | undefined;
  #page: Page | undefined;
  /** The open address shares its page and context with an earlier one. */
  #reused = false;
  #response: Response | null = null;
  #loaded: Response[] = [];
  #requested: Request[] = [];

  readonly #browser: Browser;
  readonly #baseURL: string;

  constructor(browser: Browser, baseURL: string) {
    this.#browser = browser;
    this.#baseURL = baseURL;
  }

  /**
   * Opens an address with the visitor's settings and keeps the response: in a new page and
   * context, unless `reuse` allows the last ones (see OpenOptions).
   */
  async open(path: string, options: OpenOptions = {}): Promise<Page> {
    const settings = JSON.stringify([
      this.javaScript,
      this.width,
      this.colorScheme,
      this.reducedMotion,
      this.touch,
      this.servedFrom,
    ]);
    const last = this.#context;
    this.#reused =
      options.reuse === true &&
      options.prepare === undefined &&
      last !== undefined &&
      !last.prepared &&
      last.settings === settings;
    this.#loaded = [];
    this.#requested = [];
    this.#response = null;
    const page = this.#reused && this.#page ? this.#page : await this.#newPage(settings, options);
    const { viewport } = this.#context ?? {};
    if (viewport && JSON.stringify(page.viewportSize()) !== JSON.stringify(viewport)) {
      await page.setViewportSize(viewport);
    }
    this.#page = page;
    this.#response = await page.goto(path, { waitUntil: options.waitUntil ?? 'load' });
    return page;
  }

  /** Closes the last context, and opens a page in a new one made with the visitor's settings. */
  async #newPage(settings: string, options: OpenOptions): Promise<Page> {
    await this.#context?.context.close();
    this.#context = await this.#newContext(settings, options);
    const page = await this.#context.context.newPage();
    this.#context.viewport = page.viewportSize();
    return page;
  }

  async #newContext(settings: string, options: OpenOptions): Promise<OpenContext> {
    const context = await this.#browser.newContext({
      baseURL: this.#baseURL,
      javaScriptEnabled: this.javaScript,
      ...(this.colorScheme ? { colorScheme: this.colorScheme } : {}),
      ...(this.reducedMotion ? { reducedMotion: this.reducedMotion } : {}),
      ...(this.touch ? { hasTouch: true } : {}),
      ...(this.width ? { viewport: { width: this.width, height: 720 } } : {}),
    });
    context.on('response', (response) => this.#loaded.push(response));
    context.on('request', (request) => this.#requested.push(request));
    // Routing every request turns the context's HTTP cache off, so a reused context fetches from
    // the server as a new one does. With it on, WebKit could stall a reused page's load while it
    // revalidated cached files.
    await context.route('**/*', (route) => route.fallback());
    if (this.servedFrom !== undefined) await this.#serveBuild(context, this.servedFrom);
    await options.prepare?.(context);
    return { context, settings, prepared: options.prepare !== undefined, viewport: null };
  }

  /** Stops a step reading what a page in a reused context loaded: its cache may have answered. */
  #fresh(what: string): void {
    if (this.#reused) {
      throw new Error(`${what} can't be read for a page opened in a reused context; open it anew.`);
    }
  }

  async #serveBuild(context: BrowserContext, dist: string): Promise<void> {
    await context.route(`${this.#baseURL}/**`, (route) => {
      const file = builtFile(dist, route.request().url());
      return file ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
    });
  }

  get page(): Page {
    if (!this.#page) throw new Error('No page is open yet.');
    return this.#page;
  }

  /** Every response the last opened page received: the page itself and what it loaded. */
  get loaded(): readonly Response[] {
    this.#fresh('What the page loaded');
    return this.#loaded;
  }

  /** Every request the last opened page sent, answered or not. */
  get requested(): readonly Request[] {
    this.#fresh('What the page requested');
    return this.#requested;
  }

  /**
   * The script the open page holds or loaded: script elements, event-handler attributes,
   * `javascript:` links and script requests. "Script" is script a browser runs, so a JSON-LD data
   * block is not one (whitepaper §4.5, ADR-0064).
   */
  async scripts(): Promise<string[]> {
    this.#fresh('The scripts the page loaded');
    const held = await this.page.evaluate(() =>
      [...document.querySelectorAll('*')].flatMap((el) => [
        ...(el.localName === 'script' &&
        el.getAttribute('type')?.trim().toLowerCase() !== 'application/ld+json'
          ? [`<script ${el.getAttribute('src') ?? 'inline'}>`]
          : []),
        ...el
          .getAttributeNames()
          .filter((name) => /^on/i.test(name))
          .map((name) => `<${el.localName} ${name}>`),
        ...(/^\s*javascript:/i.test(el.getAttribute('href') ?? '')
          ? [`<${el.localName} href>`]
          : []),
      ]),
    );
    const loaded = this.#loaded
      .filter((r) => r.request().resourceType() === 'script')
      .map((r) => r.url());
    return [...held, ...loaded];
  }

  get response(): Response {
    this.#fresh('The response');
    if (!this.#response) throw new Error('The last address gave no response.');
    return this.#response;
  }

  async close(): Promise<void> {
    await this.#context?.context.close();
  }
}

export const test = base.extend<{ visitor: Visitor }>({
  visitor: async ({ browser, baseURL }, use) => {
    const visitor = new Visitor(browser, baseURL ?? '');
    await use(visitor);
    await visitor.close();
  },
});

export const { Given, When, Then, After } = createBdd(test);
