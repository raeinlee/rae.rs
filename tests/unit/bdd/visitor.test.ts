// When the BDD visitor (tests/bdd/steps/fixtures.ts) may open an address in the page and browser
// context it already has, instead of new ones. They are reused only when the step asks for it, the
// settings are the same, and nothing set up routes in the context; the page gets its viewport
// back, and what a reused page loaded is never read.

import type { Browser } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { Visitor } from '../../bdd/steps/fixtures.ts';

interface FakePage {
  closed: boolean;
  visited: string[];
  viewport: { width: number; height: number };
}

interface FakeContext {
  options: Record<string, unknown>;
  closed: boolean;
  pages: FakePage[];
  routes: string[];
}

/** A browser that records the contexts it made and the pages opened in them. */
function fakeBrowser() {
  const contexts: FakeContext[] = [];
  const browser = {
    newContext: async (options: Record<string, unknown>) => {
      const made: FakeContext = { options, closed: false, pages: [], routes: [] };
      contexts.push(made);
      const context = {
        on: () => context,
        route: async (pattern: string) => {
          made.routes.push(pattern);
        },
        close: async () => {
          made.closed = true;
        },
        newPage: async () => {
          const opened: FakePage = {
            closed: false,
            visited: [],
            viewport: { width: 1280, height: 720 },
          };
          made.pages.push(opened);
          const page = {
            context: () => context,
            goto: async (path: string) => {
              opened.visited.push(path);
              return { status: () => 200 };
            },
            viewportSize: () => ({ ...opened.viewport }),
            setViewportSize: async (size: { width: number; height: number }) => {
              opened.viewport = { ...size };
            },
            close: async () => {
              opened.closed = true;
            },
          };
          return page;
        },
      };
      return context;
    },
  };
  return { browser: browser as unknown as Browser, contexts };
}

const visitorWith = () => {
  const fake = fakeBrowser();
  return { visitor: new Visitor(fake.browser, 'http://site.test'), contexts: fake.contexts };
};

describe('the visitor reuses a context', () => {
  it('and its page when the step asks and the settings are the same', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/');
    await visitor.open('/about/', { reuse: true });
    await visitor.open('/work/', { reuse: true });
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.closed).toBe(false);
    expect(contexts[0]?.pages).toHaveLength(1);
    expect(contexts[0]?.pages[0]?.visited).toEqual(['/', '/about/', '/work/']);
  });

  it('giving the page back the viewport it was made with, after a step resized it', async () => {
    const { visitor, contexts } = visitorWith();
    const page = await visitor.open('/');
    await page.setViewportSize({ width: 640, height: 360 });
    await visitor.open('/about/', { reuse: true });
    expect(contexts[0]?.pages[0]?.viewport).toEqual({ width: 1280, height: 720 });
  });

  it('only once a context is open: the first page always gets a new one', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/', { reuse: true });
    expect(contexts).toHaveLength(1);
  });
});

describe('the visitor opens a new context', () => {
  it('when the step does not ask to reuse one, closing the last', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/');
    await visitor.open('/about/');
    expect(contexts.map((c) => c.closed)).toEqual([true, false]);
  });

  const changes: [string, (v: Visitor) => void][] = [
    ['JavaScript', (v) => (v.javaScript = false)],
    ['width', (v) => (v.width = 320)],
    ['color scheme', (v) => (v.colorScheme = 'dark')],
    ['build it serves', (v) => (v.servedFrom = '/tmp/a-build/dist')],
  ];

  it.each(changes)('when the %s changed', async (_setting, change) => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/');
    change(visitor);
    await visitor.open('/about/', { reuse: true });
    expect(contexts.map((c) => c.closed)).toEqual([true, false]);
  });

  it('when the build it serves changed to another build', async () => {
    const { visitor, contexts } = visitorWith();
    visitor.servedFrom = '/tmp/a-build/dist';
    await visitor.open('/');
    visitor.servedFrom = '/tmp/another-build/dist';
    await visitor.open('/', { reuse: true });
    expect(contexts).toHaveLength(2);
  });

  it('when the step prepares the context itself', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/');
    await visitor.open('/about/', { reuse: true, prepare: async () => undefined });
    expect(contexts).toHaveLength(2);
  });

  it('after a page whose context a step prepared', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/', { prepare: async () => undefined });
    await visitor.open('/about/', { reuse: true });
    expect(contexts).toHaveLength(2);
  });

  it('with the settings the visitor has when the page opens', async () => {
    const { visitor, contexts } = visitorWith();
    visitor.javaScript = false;
    visitor.width = 320;
    visitor.colorScheme = 'dark';
    await visitor.open('/');
    expect(contexts[0]?.options).toMatchObject({
      baseURL: 'http://site.test',
      javaScriptEnabled: false,
      colorScheme: 'dark',
      viewport: { width: 320, height: 720 },
    });
  });
});

describe('the HTTP cache', () => {
  // Routing every request turns a context's HTTP cache off (Playwright's route()), so a reused
  // context answers from the server, as a new one does. WebKit could stall a reused page's load
  // while it revalidated cached files.
  it('is off in every context the visitor makes, by a route for every request', async () => {
    const { visitor, contexts } = visitorWith();
    await visitor.open('/');
    visitor.javaScript = false;
    await visitor.open('/about/', { reuse: true });
    expect(contexts.map((c) => c.routes)).toEqual([['**/*'], ['**/*']]);
  });
});

describe('what a page loaded', () => {
  it('can be read when the page opened in a new context', async () => {
    const { visitor } = visitorWith();
    await visitor.open('/');
    expect(visitor.loaded).toEqual([]);
    expect(visitor.requested).toEqual([]);
    expect(visitor.response.status()).toBe(200);
  });

  it('cannot be read when the page opened in a reused context', async () => {
    const { visitor } = visitorWith();
    await visitor.open('/');
    await visitor.open('/about/', { reuse: true });
    expect(() => visitor.loaded).toThrow(/reused/);
    expect(() => visitor.requested).toThrow(/reused/);
    expect(() => visitor.response).toThrow(/reused/);
    await expect(visitor.scripts()).rejects.toThrow(/reused/);
  });

  it('can be read again once a page opens in a new context', async () => {
    const { visitor } = visitorWith();
    await visitor.open('/');
    await visitor.open('/about/', { reuse: true });
    await visitor.open('/work/');
    expect(visitor.loaded).toEqual([]);
  });
});
