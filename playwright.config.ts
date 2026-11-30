// Acceptance and browser tests against the built site (ADR-0008). G-BDD and G-NOJS check from
// their results that every scenario and route ran and passed in all three engines, so a project
// left out here fails them.

import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

// Not Astro's default 4321, which a developer's own preview server may hold. SITE_PORT overrides.
const PORT = Number(process.env.SITE_PORT) || 4399;
const BASE_URL = `http://127.0.0.1:${PORT}`;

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
  // wrangler.jsonc, so the tests see the same _headers and 404 handling as the host.
  webServer: {
    // The same pinned Node that runs Playwright, with no wrapper, so stopping it stops the server.
    command: `${JSON.stringify(process.execPath)} node_modules/wrangler/bin/wrangler.js dev --ip 127.0.0.1 --port ${PORT} --show-interactive-dev-session=false --log-level warn`,
    // No telemetry from test runs.
    env: { WRANGLER_SEND_METRICS: 'false' },
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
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
