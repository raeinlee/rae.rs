// The path grammar and the state's root (whitepaper §4.4.3).

import { describe, expect, it } from 'vitest';
import { isDocumentPath, rootOf } from '../src/tree.ts';
import { asBytes, BLOCK_1_ROOT, DOCUMENTS } from './support.ts';

describe('the path grammar', () => {
  it.each(['site.json', 'posts/a.md', 'posts/a-1-b2.md', 'work/x9.md', 'log/2026-01-a.json'])(
    'takes %s',
    (path) => expect(isDocumentPath(path)).toBe(true),
  );

  it.each([
    'drafts/a.md',
    'posts/drafts/a.md',
    'drafts/posts/a.md',
    'site.yml',
    'xsite.json',
    'site.jsonx',
    'sitexjson',
    'posts/a.json',
    'posts/axmd',
    'work/axmd',
    'log/axjson',
    'log/a.md',
    'posts/.md',
    'posts/A.md',
    'posts/a--b.md',
    'posts/-a.md',
    'posts/a-.md',
    'posts/../a.md',
    '../posts/a.md',
    '/posts/a.md',
    'posts/a.md\n',
    'posts/a.md/',
    'posts/é.md',
    '',
  ])('refuses %j', (path) => expect(isDocumentPath(path)).toBe(false));
});

describe('the root', () => {
  it('is the worked example’s, whatever order the documents come in', () => {
    expect(rootOf(asBytes(DOCUMENTS))).toBe(BLOCK_1_ROOT);
    const reversed = Object.fromEntries(Object.entries(DOCUMENTS).reverse());
    expect(rootOf(asBytes(reversed))).toBe(BLOCK_1_ROOT);
  });

  it('covers every path and every byte', () => {
    const roots = [
      { 'posts/a.md': 'x' },
      { 'posts/b.md': 'x' },
      { 'posts/a.md': 'y' },
      { 'posts/a.md': 'x', 'posts/b.md': 'x' },
      {},
    ].map((documents) => rootOf(asBytes(documents)));
    expect(new Set(roots).size).toBe(roots.length);
    expect(roots.at(-1)).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});
