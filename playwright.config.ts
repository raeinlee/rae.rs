// Acceptance and browser tests against the built site (ADR-0008). G-BDD and G-NOJS check from
// their results that every scenario and route ran and passed in all three engines, so a project
// left out here fails them.

import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

const PORT = 4321;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const bddTestDir = defineBddConfig({
  features: 'features/**/*.feature',
  steps: 'tests/bdd/steps/**/*.ts',
  importTestFrom: 'tests/bdd/steps/fixtures.ts',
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
  // Serves dist/ like the host: unknown addresses get 404.html with status 404. S0.9a switches
  // this to wrangler dev with the deploy config.
  webServer: {
    command: `pnpm exec astro preview --host 127.0.0.1 --port ${PORT}`,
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
