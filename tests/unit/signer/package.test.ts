// The signer's own package.json and lockfile hold the versions this repository tests it with
// (ADR-0080, ADR-0153).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
/** The packages a lockfile pins for the project, with their hashes. */
const locked = (file: string): Record<string, { resolution: unknown }> =>
  parseAllDocuments(readFileSync(file, 'utf8')).at(-1)?.toJS().packages;

describe('the signer’s versions', () => {
  it('are the repository’s, for Node, pnpm and @noble', () => {
    const site = json('package.json');
    const signer = json('signer/package.json');
    expect(signer.devEngines).toEqual(site.devEngines);
    expect(signer.packageManager).toBe(site.packageManager);
    for (const [name, version] of Object.entries(signer.dependencies)) {
      expect(site.dependencies[name]).toBe(version);
    }
  });

  it('are pinned by hash in its own lockfile, which holds nothing else', () => {
    const own = locked('signer/pnpm-lock.yaml');
    const site = locked('pnpm-lock.yaml');
    const noble = Object.keys(own).filter((name) => !name.startsWith('node@'));
    expect(noble).toEqual(['@noble/curves@2.4.0', '@noble/hashes@2.4.0']);
    for (const name of Object.keys(own)) expect(own[name]).toEqual(site[name]);
  });
});
