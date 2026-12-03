// Browser title properties (ADR-0050): never longer than the limit, unchanged when it fits, and
// otherwise a whole-character prefix of the title followed by "…". The number of cases comes from
// gates/thresholds.json (unit.propertyRuns).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { browserTitle, TITLE_MAX } from '../../../src/lib/page/title.ts';

const graphemes = (text: string) =>
  [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);

const title = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 120 }),
  fc.string({ unit: 'binary', maxLength: 120 }),
);
/** Titles over the limit, so every case is cut: mixed scripts, emoji and combining marks. */
const longTitle = fc.oneof(
  fc.string({ unit: 'grapheme', minLength: TITLE_MAX + 1, maxLength: 140 }),
  fc.string({ unit: 'binary', minLength: TITLE_MAX + 1, maxLength: 140 }),
);

describe('browserTitle', () => {
  it('is never longer than the limit, and keeps a title that fits', () => {
    fc.assert(
      fc.property(title, (text) => {
        const result = browserTitle(text);
        expect(result.length).toBeLessThanOrEqual(TITLE_MAX);
        if (text.length <= TITLE_MAX) expect(result).toBe(text);
      }),
    );
  });

  it('cuts a long title after a whole character, before an ellipsis', () => {
    fc.assert(
      fc.property(longTitle, (text) => {
        const result = browserTitle(text);
        expect(text.length).toBeGreaterThan(TITLE_MAX);
        expect(result.endsWith('…')).toBe(true);
        const kept = result.slice(0, -1);
        expect(text.startsWith(kept)).toBe(true);
        expect(kept).toBe(kept.trimEnd());
        const whole = graphemes(text);
        const boundaries = whole.map((_, i) => whole.slice(0, i).join(''));
        expect(boundaries).toContain(kept);
      }),
    );
  });
});
