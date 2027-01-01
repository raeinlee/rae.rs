// The difference between two texts in `diff -u`'s form (whitepaper §4.4.9 step 6), with every
// hidden character shown.

import { visible } from './text.ts';

/** Equal lines shown around a change. */
const CONTEXT = 3;
/**
 * Above this many pairs of lines (4,000 × 4,000), two texts aren't compared line by line: the old
 * one is shown removed and the new one added. Nothing is left out, only matched up.
 */
const MAX_PAIRS = 16_000_000;

interface Line {
  kind: ' ' | '-' | '+';
  /** With its line feed, if it has one. */
  text: string;
}

/** A text's lines, each with its line feed. */
const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

const all = (kind: Line['kind'], lines: string[]): Line[] => lines.map((text) => ({ kind, text }));

/** How many lines before[i…] and after[j…] can share, for every i and j. */
function sharedCounts(before: string[], after: string[]): (i: number, j: number) => number {
  const width = after.length + 1;
  const counts = new Uint32Array((before.length + 1) * width);
  const shared = (i: number, j: number) => counts[i * width + j] as number;
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const same = before[i] === after[j];
      counts[i * width + j] = same
        ? shared(i + 1, j + 1) + 1
        : Math.max(shared(i + 1, j), shared(i, j + 1));
    }
  }
  return shared;
}

/** Every line of both texts, in order, with as many as possible shared. */
function compare(before: string[], after: string[], maxPairs: number): Line[] {
  if (before.length * after.length > maxPairs) return [...all('-', before), ...all('+', after)];
  const shared = sharedCounts(before, after);
  const lines: Line[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      lines.push({ kind: ' ', text: before[i++] as string });
      j++;
    } else if (shared(i + 1, j) >= shared(i, j + 1)) {
      lines.push({ kind: '-', text: before[i++] as string });
    } else {
      lines.push({ kind: '+', text: after[j++] as string });
    }
  }
  return [...lines, ...all('-', before.slice(i)), ...all('+', after.slice(j))];
}

/** Where each hunk starts and ends: the changes, each with its context, joined where they meet. */
function hunkRanges(lines: Line[]): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  for (const [index, { kind }] of lines.entries()) {
    if (kind === ' ') continue;
    const last = ranges.at(-1);
    const end = Math.min(index + 1 + CONTEXT, lines.length);
    if (last && index - CONTEXT <= last.end) last.end = end;
    else ranges.push({ start: Math.max(index - CONTEXT, 0), end });
  }
  return ranges;
}

/** `start,count` as `diff -u` writes it: no count of 1, and the line before when it is 0. */
function rangeOf(skipped: number, count: number): string {
  if (count === 1) return `${skipped + 1}`;
  return `${count === 0 ? skipped : skipped + 1},${count}`;
}

const without = (kind: Line['kind'], lines: Line[]) =>
  lines.filter((line) => line.kind !== kind).length;

function show({ kind, text }: Line): string[] {
  if (text.endsWith('\n')) return [kind + visible(text.slice(0, -1))];
  return [kind + visible(text), '\\ No newline at end of file'];
}

/** The lines of a document's diff. An undefined text is a document that isn't there. */
export function unifiedDiff(
  path: string,
  before: string | undefined,
  after: string | undefined,
  maxPairs = MAX_PAIRS,
): string[] {
  const lines = compare(linesOf(before ?? ''), linesOf(after ?? ''), maxPairs);
  const hunks = hunkRanges(lines).flatMap(({ start, end }) => {
    const earlier = lines.slice(0, start);
    const hunk = lines.slice(start, end);
    const old = rangeOf(without('+', earlier), without('+', hunk));
    const now = rangeOf(without('-', earlier), without('-', hunk));
    return [`@@ -${old} +${now} @@`, ...hunk.flatMap(show)];
  });
  return [
    `--- ${before === undefined ? '/dev/null' : `a/${path}`}`,
    `+++ ${after === undefined ? '/dev/null' : `b/${path}`}`,
    ...hunks,
  ];
}
