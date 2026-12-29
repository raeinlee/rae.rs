// Steps for features/site/security-headers.feature (R-NFR-06). The served headers are checked
// with the same rules G-HEADERS applies to the deploy config, so the two can't drift apart.

import { expect } from '@playwright/test';
import { headerProblems, scriptPolicyProblems } from '../../../gates/scripts/headers.ts';
import { findRoutes, pageRoutes } from '../../../gates/scripts/routes.ts';
import { allowForPages, Then, UNKNOWN_ADDRESS, When } from './fixtures.ts';

/** The headers of each address requested by "I request every address the site serves". */
export const served = new Map<string, Record<string, string>>();
/** Per page opened: the cookies the browser held, and every response the page brought. */
const opened = new Map<string, { cookies: number; setCookie: string[]; scripts: string[] }>();

const everyAddress = () => [...findRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];
const everyPage = () => [...pageRoutes('dist').map((route) => route.url), UNKNOWN_ADDRESS];

When('I request every address the site serves, and one it does not', async ({ request }) => {
  served.clear();
  for (const url of everyAddress()) {
    const response = await request.get(url, { maxRedirects: 0 });
    served.set(url, response.headers());
  }
});

When(
  'I open every page of the site, and an address it does not serve',
  async ({ visitor, $testInfo }) => {
    opened.clear();
    const pages = everyPage();
    allowForPages($testInfo, pages.length);
    for (const url of pages) {
      const page = await visitor.open(url);
      const origin = new URL(page.url()).origin;
      const loaded = visitor.loaded;
      opened.set(url, {
        cookies: (await page.context().cookies()).length,
        setCookie: loaded.flatMap((r) => (r.headers()['set-cookie'] ? [r.url()] : [])),
        scripts: loaded
          .filter((r) => r.request().resourceType() === 'script')
          .flatMap((r) => (new URL(r.url()).origin === origin ? [] : [r.url()])),
      });
    }
  },
);

Then('every response carries the required security headers', () => {
  expect(served.size).toBeGreaterThan(1);
  const problems = [...served].flatMap(([url, headers]) =>
    headerProblems(new Map(Object.entries(headers))).map((p) => `${url}: ${p}`),
  );
  expect(problems).toEqual([]);
});

Then("no response's content security policy allows inline scripts", () => {
  expect(served.size).toBeGreaterThan(1);
  const problems = [...served].flatMap(([url, headers]) => {
    const csp = headers['content-security-policy'];
    if (csp === undefined) return [`${url}: no content security policy.`];
    return scriptPolicyProblems(csp).map((p) => `${url}: ${p}`);
  });
  expect(problems).toEqual([]);
});

Then('a script written into any page does not run', async ({ visitor, $testInfo }) => {
  const ran: string[] = [];
  const pages = everyPage();
  allowForPages($testInfo, pages.length);
  for (const url of pages) {
    const page = await visitor.open(url);
    // An inline script runs as soon as it is added, unless the page's policy blocks it.
    const executed = await page.evaluate(() => {
      const flag = window as unknown as { inlineScriptRan?: boolean };
      flag.inlineScriptRan = false;
      const script = document.createElement('script');
      script.textContent = 'window.inlineScriptRan = true;';
      document.head.append(script);
      return flag.inlineScriptRan;
    });
    if (executed) ran.push(url);
  }
  expect(ran).toEqual([]);
});

Then('no response set a cookie', () => {
  expect(opened.size).toBeGreaterThan(1);
  expect([...opened.values()].flatMap((page) => page.setCookie)).toEqual([]);
});

Then('the browser holds no cookie for the site', () => {
  expect(opened.size).toBeGreaterThan(1);
  const withCookies = [...opened].filter(([, page]) => page.cookies > 0).map(([url]) => url);
  expect(withCookies).toEqual([]);
});

Then('every script the pages loaded came from the site itself', () => {
  expect(opened.size).toBeGreaterThan(1);
  expect([...opened.values()].flatMap((page) => page.scripts)).toEqual([]);
});
