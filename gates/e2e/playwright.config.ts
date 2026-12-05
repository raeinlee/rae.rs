// G-FIT's Playwright config (ADR-0066). Owner-controlled, so the spec it runs lives under gates/.
// Everything else comes from the repository's playwright.config.ts: the same e2e projects, one
// per engine, and the same wrangler server for dist/ (ADR-0019), started from the repo root.

import { join } from 'node:path';
import { defineConfig, type Project } from '@playwright/test';
import base from '../../playwright.config.ts';

const ROOT = join(import.meta.dirname, '..', '..');

export default defineConfig({
  ...base,
  outputDir: join(ROOT, 'test-results', 'fit'),
  ...(base.webServer ? { webServer: { ...base.webServer, cwd: ROOT } } : {}),
  projects: (base.projects ?? [])
    .filter((p: Project) => p.name?.startsWith('e2e-'))
    .map((p: Project) => ({ ...p, testDir: import.meta.dirname })),
});
