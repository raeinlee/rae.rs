// CODEOWNERS covers whitepaper §6.3's list, gives every other path to the owner through a
// catch-all first line, and leaves src/content/_mock/ without an owner.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_CONTROLLED } from '../scripts/labels.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const OWNER = '@raeinlee';
const CATCH_ALL = '*';

interface Rule {
  pattern: string;
  owners: string[];
}

const rules: Rule[] = readFileSync(join(ROOT, 'CODEOWNERS'), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'))
  .map((line) => {
    const [pattern = '', ...owners] = line.split(/\s+/);
    return { pattern, owners };
  });

/** The owners GitHub gives a path: those of the last rule that matches it. */
function ownersOf(path: string): string[] {
  const matching = rules.filter(({ pattern }) => {
    if (pattern === CATCH_ALL) return true;
    const anchored = pattern.slice(1);
    return pattern.endsWith('/') ? path.startsWith(anchored) : path === anchored;
  });
  return matching.at(-1)?.owners ?? [];
}

/** §6.3's list: the owner-controlled files, plus real content. */
const OWNED = [...OWNER_CONTROLLED, 'src/content/'];

describe('CODEOWNERS', () => {
  it('starts with the one catch-all "*", so every PR requests the owner\'s review', () => {
    expect(rules[0]).toEqual({ pattern: CATCH_ALL, owners: [OWNER] });
  });

  it('uses only anchored paths after it: "/dir/" for a folder, "/file" for a file', () => {
    for (const { pattern } of rules.slice(1)) expect(pattern).toMatch(/^\/[^*?[\]!]+$/);
  });

  it('names only the owner', () => {
    for (const { owners } of rules) for (const owner of owners) expect(owner).toBe(OWNER);
  });

  it.each(OWNED.map((p) => (p.endsWith('/') ? `${p}deep/x.txt` : p)))(
    'gives %s to the owner',
    (path) => {
      expect(ownersOf(path)).toEqual([OWNER]);
    },
  );

  it.each(['src/content/_mock/site.yml', 'src/content/_mock/posts/a.md'])(
    'leaves %s without an owner',
    (path) => {
      expect(ownersOf(path)).toEqual([]);
    },
  );

  it.each([
    'src/lib/a.ts',
    'docs/plan.md',
    'docs/adr/0016-x.md',
    'ledger/chain.json',
    'package.json',
  ])('gives %s to the owner through the catch-all', (path) => {
    expect(ownersOf(path)).toEqual([OWNER]);
  });

  it('names no path under ledger/, which this repository no longer holds (ADR-0077)', () => {
    expect(rules.filter(({ pattern }) => pattern.startsWith('/ledger/'))).toEqual([]);
  });

  it('is the only CODEOWNERS file GitHub would read', () => {
    expect(existsSync(join(ROOT, '.github', 'CODEOWNERS'))).toBe(false);
    expect(existsSync(join(ROOT, 'docs', 'CODEOWNERS'))).toBe(false);
  });
});
