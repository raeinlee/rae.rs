// The diff the owner reads before signing (whitepaper §4.4.9 step 6), in `diff -u`'s form.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { unifiedDiff } from '../src/diff.ts';

const numbered = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${from + i}\n`).join('');

describe('a diff', () => {
  it('names an added and a removed document, with every line', () => {
    expect(unifiedDiff('posts/a.md', undefined, 'x\ny\n')).toEqual([
      '--- /dev/null',
      '+++ b/posts/a.md',
      '@@ -0,0 +1,2 @@',
      '+x',
      '+y',
    ]);
    expect(unifiedDiff('posts/a.md', 'x\n', undefined)).toEqual([
      '--- a/posts/a.md',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-x',
    ]);
    expect(unifiedDiff('posts/a.md', undefined, '')).toEqual(['--- /dev/null', '+++ b/posts/a.md']);
  });

  it('shows three lines around a change, and joins changes close together', () => {
    const before = numbered(1, 30);
    const after = before.replace('10\n', 'ten\n').replace('16\n', '').replace('25\n', '25\nnew\n');
    // What `diff -u` prints for the same two files.
    expect(unifiedDiff('site.json', before, after)).toEqual([
      '--- a/site.json',
      '+++ b/site.json',
      '@@ -7,13 +7,12 @@',
      ' 7',
      ' 8',
      ' 9',
      '-10',
      '+ten',
      ' 11',
      ' 12',
      ' 13',
      ' 14',
      ' 15',
      '-16',
      ' 17',
      ' 18',
      ' 19',
      '@@ -23,6 +22,7 @@',
      ' 23',
      ' 24',
      ' 25',
      '+new',
      ' 26',
      ' 27',
      ' 28',
    ]);
  });

  it('splits changes with more than six equal lines between them', () => {
    const before = numbered(1, 12);
    const hunks = (after: string) =>
      unifiedDiff('site.json', before, after).filter((line) => line.startsWith('@@'));
    expect(hunks(before.replace('2\n', 'x\n').replace('9\n', 'y\n'))).toHaveLength(1);
    expect(hunks(before.replace('2\n', 'x\n').replace('10\n', 'y\n'))).toEqual([
      '@@ -1,5 +1,5 @@',
      '@@ -7,6 +7,6 @@',
    ]);
  });

  it('marks a missing final line feed', () => {
    expect(unifiedDiff('log/a.json', 'x', 'x\n')).toEqual([
      '--- a/log/a.json',
      '+++ b/log/a.json',
      '@@ -1 +1 @@',
      '-x',
      '\\ No newline at end of file',
      '+x',
    ]);
  });

  it('shows hidden characters in every kind of line', () => {
    const shown = unifiedDiff('site.json', '\u202Ea\nb\u200B\n', '\u202Ea\nc\u001B\n');
    expect(shown.slice(3)).toEqual([' <U+202E>a', '-b<U+200B>', '+c<U+001B>']);
  });

  it('falls back to whole texts when comparing them line by line would take too long', () => {
    expect(unifiedDiff('site.json', 'a\nb\nc\n', 'b\nc\nd\n', 8).slice(3)).toEqual([
      '-a',
      '-b',
      '-c',
      '+b',
      '+c',
      '+d',
    ]);
    expect(unifiedDiff('site.json', 'a\nb\nc\n', 'b\nc\nd\n', 9).slice(3)).toEqual([
      '-a',
      ' b',
      ' c',
      '+d',
    ]);
  });

  it('matches up as many lines as it can', () => {
    const lines = fc.array(fc.constantFrom('a\n', 'b\n', 'c\n'), { maxLength: 7 });
    fc.assert(
      fc.property(lines, lines, (before, after) => {
        const diff = unifiedDiff('site.json', before.join(''), after.join(''));
        const added = diff.slice(2).filter((line) => line.startsWith('+')).length;
        expect(after.length - added).toBe(longestShared(before, after));
      }),
    );
  });

  it('holds both texts whole: its lines give back the old and the new one', () => {
    const text = fc
      .array(fc.constantFrom('a', 'b', 'c', '', ' '), { maxLength: 12 })
      .map((lines) => lines.join('\n'));
    fc.assert(
      fc.property(text, text, (before, after) => {
        const lines = unifiedDiff('site.json', before, after).slice(2);
        expect(apply(before, lines)).toBe(after);
      }),
    );
  });
});

/** The most lines two texts can share, in order, by trying everything. */
function longestShared([a, ...before]: string[], [b, ...after]: string[]): number {
  if (a === undefined || b === undefined) return 0;
  if (a === b) return 1 + longestShared(before, after);
  return Math.max(longestShared([a, ...before], after), longestShared(before, [b, ...after]));
}

/** The old file's line a hunk starts after, or undefined for a line that starts no hunk. */
function hunkStart(line: string): number | undefined {
  const hunk = /^@@ -(\d+)(?:,(\d+))? /.exec(line);
  return hunk ? Number(hunk[1]) - (hunk[2] === '0' ? 0 : 1) : undefined;
}

/** Applies a unified diff the way `patch` does, checking every context and removed line. */
function apply(before: string, diff: string[]): string {
  const old = before.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const out: string[] = [];
  let at = 0;
  const change = (kind: string, text: string) => {
    if (kind !== '+') expect(old[at++]).toBe(text);
    if (kind !== '-') out.push(text);
  };
  for (const [index, line] of diff.entries()) {
    const start = hunkStart(line);
    if (start !== undefined) out.push(...old.slice(at, start));
    at = start ?? at;
    if (start !== undefined || line.startsWith('\\')) continue;
    const ending = diff[index + 1]?.startsWith('\\') ? '' : '\n';
    change(line.charAt(0), line.slice(1) + ending);
  }
  return [...out, ...old.slice(at)].join('');
}
