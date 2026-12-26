// The production Worker's configuration (whitepaper §4.6.5, ADR-0071, ADR-0135): what the owner's
// publication workflow will upload with. Nothing uses it before M5.

import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { deployConfigProblems } from '../../../gates/scripts/headers.ts';

const text = readFileSync('wrangler.production.jsonc', 'utf8');
const read = (name: string) =>
  ts.parseConfigFileTextToJson(name, readFileSync(name, 'utf8')).config as Record<string, unknown>;
const production = read('wrangler.production.jsonc');

describe('wrangler.production.jsonc', () => {
  it('serves dist/ as static assets with the 404 page and no Worker script', () => {
    expect(deployConfigProblems(text)).toEqual([]);
    expect(production.name).toBe('rae-rs');
  });

  it('gives a publication no preview address, and has no settings for Git previews', () => {
    expect(production.preview_urls).toBe(false);
    expect(production).not.toHaveProperty('previews');
  });

  it('serves the site exactly as the engineering configuration does', () => {
    const engineering = read('wrangler.jsonc');
    expect(production.assets).toEqual(engineering.assets);
    expect(production.compatibility_date).toBe(engineering.compatibility_date);
  });
});
