// The acceptance tests can run against a deployed site (S0.12, ADR-0026): with SITE_URL set,
// Playwright targets that address and starts no local server, so the production check tests what
// Cloudflare serves, not a local imitation of it. Without SITE_URL, nothing changes for the gates.

import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadConfig() {
  vi.resetModules();
  const { default: config } = await import('../../../playwright.config.ts');
  return config;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('playwright.config.ts, for a deployed site', () => {
  it('targets SITE_URL and starts no local server when it is set', async () => {
    vi.stubEnv('SITE_URL', 'https://personal.example.workers.dev');
    const config = await loadConfig();
    expect(config.use?.baseURL).toBe('https://personal.example.workers.dev');
    expect(config.webServer).toBeUndefined();
  });

  it('drops a trailing slash, so addresses join the same way as locally', async () => {
    vi.stubEnv('SITE_URL', 'https://personal.example.workers.dev/');
    const config = await loadConfig();
    expect(config.use?.baseURL).toBe('https://personal.example.workers.dev');
  });

  it('refuses a SITE_URL that is not an http or https address', async () => {
    vi.stubEnv('SITE_URL', 'personal.example.workers.dev');
    await expect(loadConfig()).rejects.toThrow(/SITE_URL/);
    vi.stubEnv('SITE_URL', 'file:///etc/passwd');
    await expect(loadConfig()).rejects.toThrow(/SITE_URL/);
  });

  it('refuses a SITE_URL with a path, query or fragment', async () => {
    vi.stubEnv('SITE_URL', 'https://personal.example.workers.dev/posts/');
    await expect(loadConfig()).rejects.toThrow(/SITE_URL/);
    vi.stubEnv('SITE_URL', 'https://personal.example.workers.dev/?x=1');
    await expect(loadConfig()).rejects.toThrow(/SITE_URL/);
  });

  it('serves the built site locally with wrangler dev when SITE_URL is not set', async () => {
    vi.stubEnv('SITE_URL', '');
    const config = await loadConfig();
    expect(config.use?.baseURL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const server = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer;
    expect(server?.command).toContain('wrangler.js dev');
    expect(server?.url).toBe(config.use?.baseURL);
  });
});
