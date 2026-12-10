// When the browser checks of G-A11Y and G-NOJS (tests/e2e/) may take a page they already
// have to their next address, instead of a new page in a new context. A worker keeps one page for
// each set of context settings; a check with other settings gets a context of its own. The page
// gets back the viewport its settings give before every check, and no context keeps an HTTP cache.

import type { Browser } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { CheckPages, type PageSettings } from '../../e2e/page-reuse.ts';

interface FakePage {
  closed: boolean;
  viewport: { width: number; height: number };
}

interface FakeContext {
  options: Record<string, unknown>;
  closed: boolean;
  pages: FakePage[];
  routes: string[];
}

/** A browser that records the contexts it made, their routes and the pages opened in them. */
function fakeBrowser() {
  const contexts: FakeContext[] = [];
  const browser = {
    newContext: async (options: Record<string, unknown> = {}) => {
      const made: FakeContext = { options, closed: false, pages: [], routes: [] };
      contexts.push(made);
      const context = {
        route: async (pattern: string) => {
          made.routes.push(pattern);
        },
        close: async () => {
          made.closed = true;
          for (const page of made.pages) page.closed = true;
        },
        newPage: async () => {
          const viewport = (options.viewport as FakePage['viewport']) ?? {
            width: 1280,
            height: 720,
          };
          const opened: FakePage = { closed: false, viewport: { ...viewport } };
          made.pages.push(opened);
          return {
            isClosed: () => opened.closed,
            viewportSize: () => ({ ...opened.viewport }),
            setViewportSize: async (size: FakePage['viewport']) => {
              opened.viewport = { ...size };
            },
            close: async () => {
              opened.closed = true;
            },
          };
        },
      };
      return context;
    },
  };
  return { browser: browser as unknown as Browser, contexts };
}

const pagesWith = () => {
  const fake = fakeBrowser();
  return { pages: new CheckPages(fake.browser), contexts: fake.contexts };
};

const light375: PageSettings = {
  viewport: { width: 375, height: 800 },
  colorScheme: 'light',
};

describe('a worker reuses a page', () => {
  it('for every check with the same settings, in one context', async () => {
    const { pages, contexts } = pagesWith();
    const first = await pages.open(light375);
    const second = await pages.open({ ...light375 });
    expect(second).toBe(first);
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.pages).toHaveLength(1);
  });

  it('for each set of settings, when the settings come back', async () => {
    const { pages, contexts } = pagesWith();
    const light = await pages.open(light375);
    const dark = await pages.open({ ...light375, colorScheme: 'dark' });
    expect(await pages.open(light375)).toBe(light);
    expect(await pages.open({ ...light375, colorScheme: 'dark' })).toBe(dark);
    expect(contexts).toHaveLength(2);
    expect(contexts.map((c) => c.closed)).toEqual([false, false]);
  });
});

describe('a check gets a new context', () => {
  const changes: [string, PageSettings][] = [
    ['width', { ...light375, viewport: { width: 1280, height: 800 } }],
    ['height', { ...light375, viewport: { width: 375, height: 720 } }],
    ['colour scheme', { ...light375, colorScheme: 'dark' }],
    ['reduced motion', { ...light375, reducedMotion: 'reduce' }],
    ['JavaScript', { ...light375, javaScriptEnabled: false }],
  ];

  it.each(changes)('when its %s differs', async (_setting, other) => {
    const { pages, contexts } = pagesWith();
    const first = await pages.open(light375);
    expect(await pages.open(other)).not.toBe(first);
    expect(contexts).toHaveLength(2);
  });

  it('made with the settings the check gives, and no others', async () => {
    const { pages, contexts } = pagesWith();
    await pages.open({ ...light375, reducedMotion: 'reduce', javaScriptEnabled: false });
    await pages.open({});
    expect(contexts.map((c) => c.options)).toEqual([
      {
        viewport: { width: 375, height: 800 },
        colorScheme: 'light',
        reducedMotion: 'reduce',
        javaScriptEnabled: false,
      },
      {},
    ]);
  });

  it('when the page it had was closed, closing that context', async () => {
    const { pages, contexts } = pagesWith();
    const first = await pages.open(light375);
    await first.close();
    expect(await pages.open(light375)).not.toBe(first);
    expect(contexts.map((c) => c.closed)).toEqual([true, false]);
  });
});

describe('the viewport', () => {
  it('is put back to the settings before the next check, after a check resized it', async () => {
    const { pages, contexts } = pagesWith();
    const page = await pages.open(light375);
    await page.setViewportSize({ width: 640, height: 360 });
    await pages.open(light375);
    expect(contexts[0]?.pages[0]?.viewport).toEqual({ width: 375, height: 800 });
  });

  it('is put back to the size the page was made with, when the settings give none', async () => {
    const { pages, contexts } = pagesWith();
    const page = await pages.open({ javaScriptEnabled: false });
    await page.setViewportSize({ width: 640, height: 360 });
    await pages.open({ javaScriptEnabled: false });
    expect(contexts[0]?.pages[0]?.viewport).toEqual({ width: 1280, height: 720 });
  });
});

describe('the HTTP cache', () => {
  // Routing every request turns a context's HTTP cache off (Playwright's route()), so a reused
  // page fetches every file from the server, as a new one does (PR #63).
  it('is off in every context, by a route for every request', async () => {
    const { pages, contexts } = pagesWith();
    await pages.open(light375);
    await pages.open({ ...light375, colorScheme: 'dark' });
    expect(contexts.map((c) => c.routes)).toEqual([['**/*'], ['**/*']]);
  });
});

describe('when the worker ends', () => {
  it('every context it made is closed', async () => {
    const { pages, contexts } = pagesWith();
    await pages.open(light375);
    await pages.open({ ...light375, colorScheme: 'dark' });
    await pages.close();
    expect(contexts.map((c) => c.closed)).toEqual([true, true]);
  });

  it('and a later check starts a new context', async () => {
    const { pages, contexts } = pagesWith();
    const first = await pages.open(light375);
    await pages.close();
    expect(await pages.open(light375)).not.toBe(first);
    expect(contexts).toHaveLength(2);
  });
});
