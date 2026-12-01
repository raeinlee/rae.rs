// Acceptance and browser tests against the built site (ADR-0008). G-BDD and G-NOJS check from
// their results that every scenario and route ran and passed in all three engines, so a project
// left out here fails them.

import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

// Not Astro's default 4321, which a developer's own preview server may hold. SITE_PORT overrides.
const PORT = Number(process.env.SITE_PORT) || 4399;
const LOCAL_URL = `http://127.0.0.1:${PORT}`;

/**
 * A deployed site to test instead of the local server (ADR-0026): SITE_URL, an http or https
 * origin with no path. The production check (.github/workflows/production.yml) sets it.
 */
function deployedSite(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const url = URL.parse(value);
  const origin = url && /^https?:$/.test(url.protocol) ? url.origin : undefined;
  if (!url || origin === undefined || `${origin}/` !== url.href.replace(/\/?$/, '/')) {
    throw new Error(`SITE_URL must be an http or https origin with no path, not "${value}".`);
  }
  return origin;
}

const SITE_URL = deployedSite(process.env.SITE_URL);
const BASE_URL = SITE_URL ?? LOCAL_URL;

const bddTestDir = defineBddConfig({
  features: 'features/**/*.feature',
  steps: 'tests/bdd/steps/**/*.ts',
  outputDir: '.features-gen',
  missingSteps: 'fail-on-gen',
});

const ENGINES = [
  ['chromium', devices['Desktop Chrome']],
  ['firefox', devices['Desktop Firefox']],
  ['webkit', devices['Desktop Safari']],
] as const;

export default defineConfig({
  forbidOnly: true,
  retries: 0,
  outputDir: 'test-results',
  reporter: [['list']],
  use: { baseURL: BASE_URL },
  // Serves dist/ the way Cloudflare does (ADR-0019): wrangler dev with the deploy config in
  // wrangler.jsonc, so the tests see the same _headers and 404 handling as the host. Not started
  // when SITE_URL names a deployed site.
  ...(SITE_URL
    ? {}
    : {
        webServer: {
          // The same pinned Node that runs Playwright, with no wrapper, so stopping it stops the
          // server.
          command: `${JSON.stringify(process.execPath)} node_modules/wrangler/bin/wrangler.js dev --ip 127.0.0.1 --port ${PORT} --show-interactive-dev-session=false --log-level warn`,
          // No telemetry from test runs.
          env: { WRANGLER_SEND_METRICS: 'false' },
          url: LOCAL_URL,
          reuseExistingServer: false,
          timeout: 60_000,
        },
      }),
  projects: [
    ...ENGINES.map(([engine, device]) => ({
      name: `bdd-${engine}`,
      testDir: bddTestDir,
      use: device,
    })),
    ...ENGINES.map(([engine, device]) => ({
      name: `e2e-${engine}`,
      testDir: 'tests/e2e',
      use: device,
    })),
  ],
});
