import type { Cell, Frame } from './frame.ts';

export type Run = { text: string; tone: Cell['tone'] };

/** Each row as runs of one tone, so a page needs one element per run and not one per character. */
export function toneRuns(frame: Frame): Run[][] {
  return frame.map((row) => {
    const runs: Run[] = [];
    for (const { ch, tone } of row) {
      const last = runs.at(-1);
      if (last?.tone === tone) last.text += ch;
      else runs.push({ text: ch, tone });
    }
    return runs;
  });
}
