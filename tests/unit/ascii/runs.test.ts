// A frame's rows as runs of one tone, the form both the build and the island write.

import { expect, it } from 'vitest';
import type { Cell } from '../../../src/lib/ascii/frame.ts';
import { toneRuns } from '../../../src/lib/ascii/runs.ts';

const cell = (ch: string, tone: Cell['tone']): Cell => ({ ch, tone });

it('joins neighbours that share a tone, row by row', () => {
  const rows = [
    [cell('a', 'fg'), cell('b', 'fg'), cell('.', 'muted'), cell('c', 'fg')],
    [cell('d', 'fg')],
    [],
  ];
  expect(toneRuns(rows)).toEqual([
    [
      { text: 'ab', tone: 'fg' },
      { text: '.', tone: 'muted' },
      { text: 'c', tone: 'fg' },
    ],
    [{ text: 'd', tone: 'fg' }],
    [],
  ]);
});
