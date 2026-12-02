// The BDD test instance and its "visitor" fixture: a browser page opened with or without
// JavaScript, the response it last got, and every response its loading brought. A scenario that
// built a site of its own points the visitor at that build's folder instead of the served site.

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page, Response } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';

/** No page of the site has this address. */
export const UNKNOWN_ADDRESS = '/no-block-was-ever-mined-at-this-address/';

/** The file a static build answers a path with: the path itself, or its folder's index.html. */
function builtFile(dist: string, url: string): string | undefined {
  const path = join(dist, decodeURIComponent(new URL(url).pathname));
  const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path;
  return existsSync(file) ? file : undefined;
}

export class Visitor {
  javaScript = true;
  /** The color scheme the visitor's device prefers; the browser's default when unset. */
  colorScheme: 'light' | 'dark' | undefined;
  /** A scenario's own build (its dist/ folder) to answer requests from, instead of the server. */
  servedFrom: string | undefined;
  #page: Page | undefined;
  #response: Response | null = null;
  #loaded: Response[] = [];

  readonly #browser: Browser;
  readonly #baseURL: string;

  constructor(browser: Browser, baseURL: string) {
    this.#browser = browser;
    this.#baseURL = baseURL;
  }

  /** Opens an address in a fresh page, with JavaScript on or off as set, and keeps the response. */
  async open(path: string): Promise<Page> {
    await this.#page?.context().close();
    const context = await this.#browser.newContext({
      baseURL: this.#baseURL,
      javaScriptEnabled: this.javaScript,
      ...(this.colorScheme ? { colorScheme: this.colorScheme } : {}),
    });
    this.#loaded = [];
    context.on('response', (response) => this.#loaded.push(response));
    if (this.servedFrom !== undefined) await this.#serveBuild(context, this.servedFrom);
    this.#page = await context.newPage();
    this.#response = await this.#page.goto(path);
    return this.#page;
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
    return this.#loaded;
  }

  get response(): Response {
    if (!this.#response) throw new Error('The last address gave no response.');
    return this.#response;
  }

  async close(): Promise<void> {
    await this.#page?.context().close();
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
