// Cloudflare's build image picks Node from .node-version (ADR-0019), for production and preview
// builds alike. CI and local runs take it from devEngines in package.json. The two must name the
// same version, or Cloudflare builds and deploys with a different Node from the one the gauntlet
// checked.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..', '..');

describe('.node-version', () => {
  it("names the Node version pinned in package.json's devEngines", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const pinned: unknown = pkg.devEngines?.runtime?.version;
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    expect(readFileSync(join(ROOT, '.node-version'), 'utf8')).toBe(`${String(pinned)}\n`);
  });
});
