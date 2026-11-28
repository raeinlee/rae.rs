import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { countLines, lineAt, lineStarts, repoFiles } from '../scripts/source-files.ts';
import { gitRepo } from './git-repo.ts';

describe('repoFiles', () => {
  it('lists committed files and new files git would add, sorted', () => {
    const root = gitRepo({ 'b.ts': '', 'a/c.ts': '' }, { 'a/new.ts': '' });
    expect(repoFiles(root)).toEqual(['a/c.ts', 'a/new.ts', 'b.ts']);
  });

  it('leaves out new files that .gitignore excludes, but keeps committed ones that match it', () => {
    const root = gitRepo(
      { '.gitignore': 'ignored*\n', 'ignored-but-committed.ts': '' },
      { 'ignored-new.ts': '' },
    );
    expect(repoFiles(root)).toEqual(['.gitignore', 'ignored-but-committed.ts']);
  });

  it('limits the list to the given directories, by whole path segments', () => {
    const root = gitRepo({ 'src/lib/a.ts': '', 'src/lib/x/b.ts': '', 'src/library/c.ts': '' });
    expect(repoFiles(root, ['src/lib'])).toEqual(['src/lib/a.ts', 'src/lib/x/b.ts']);
  });

  it('leaves out paths that are not regular files, such as a link to a directory', () => {
    const root = gitRepo({ 'dir/a.ts': '' });
    symlinkSync(join(root, 'dir'), join(root, 'link'));
    expect(repoFiles(root)).toEqual(['dir/a.ts']);
  });

  it('fails outside a git repository rather than finding nothing', () => {
    const notARepo = mkdtempSync(join(tmpdir(), 'not-a-repo-'));
    writeFileSync(join(notARepo, 'a.ts'), '');
    expect(() => repoFiles(notARepo)).toThrow();
  });
});

describe('countLines', () => {
  it.each([
    ['', 0],
    ['a', 1],
    ['a\n', 1],
    ['a\nb', 2],
    ['a\nb\n', 2],
    ['\n', 1],
    ['\n\n', 2],
    ['a\r\nb\r\n', 2],
    ['a\rb', 2],
    ['a\u2028b\u2029c', 3],
  ])('counts %j as %i lines', (text, lines) => {
    expect(countLines(text)).toBe(lines);
  });
});

describe('lineStarts and lineAt', () => {
  const text = 'one\r\ntwo\rthree\nfour\u2028five\u2029six\n\nseven';

  it('find the same lines as TypeScript', () => {
    const source = ts.createSourceFile('a.ts', text, ts.ScriptTarget.Latest);
    expect(lineStarts(text)).toEqual(source.getLineStarts());
  });

  it('give the 1-based line of a position', () => {
    const starts = lineStarts(text);
    expect(lineAt(starts, 0)).toBe(1);
    expect(lineAt(starts, text.indexOf('two'))).toBe(2);
    expect(lineAt(starts, text.indexOf('five') + 2)).toBe(5);
    expect(lineAt(starts, text.indexOf('seven'))).toBe(8);
    expect(lineAt(starts, text.length)).toBe(8);
  });
});
