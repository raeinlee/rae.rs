// Cloudflare's Git integration builds each pull request with `npx wrangler preview` (Worker
// Previews, ADR-0025). That command refuses to run unless wrangler.jsonc has a `previews` block,
// and needs wrangler 4.135.0 or later. The block stays empty, so a preview runs with exactly the
// settings production does: the same static assets from ./dist and the same 404 handling. Cloudflare
// still serves a preview's 404 page only to browser page loads (ADR-0026, OD-9).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..', '..');

describe('wrangler.jsonc, for preview builds', () => {
  it('has an empty previews block, so previews use the production settings', () => {
    const text = readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8');
    const { config, error } = ts.parseConfigFileTextToJson('wrangler.jsonc', text);
    expect(error).toBeUndefined();
    expect(config.previews).toEqual({});
  });

  it('is read by a wrangler that supports Worker Previews (4.135.0 or later)', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const pinned = String(pkg.devDependencies?.wrangler ?? pkg.dependencies?.wrangler);
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    const [major = 0, minor = 0] = pinned.split('.').map(Number);
    expect(major > 4 || (major === 4 && minor >= 135)).toBe(true);
  });
});
