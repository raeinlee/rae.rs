// The layout-shift scenarios (ADR-0084 §3) judge a page by whether its fonts had loaded when its
// boxes were measured. Both readings must come from one call into the browser: a font that
// finishes loading between two calls would make a page measured with its fallback count as
// "fonts on time", and the strict rule would then fail it for re-wrapping (S1.8b).

import type { Page } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { type Box, look } from '../../bdd/steps/layout-shift.ts';

const box = (height: number): Box => ({
  name: 'h1',
  x: 0,
  y: 0,
  width: 600,
  height,
  lineHeight: 35,
  leaf: true,
  inHeader: false,
});

/**
 * A page whose one web font finishes loading right after each call into the browser returns.
 * Each call sees the page as it is at that instant: two lines of fallback, or one line of Plex.
 */
function pageWithFontArrivingBetweenCalls() {
  let fontLoaded = false;
  let calls = 0;
  const page = {
    evaluate: async () => {
      calls += 1;
      const now = { boxes: [box(fontLoaded ? 35 : 70)], fontsLoaded: fontLoaded ? 1 : 0 };
      fontLoaded = true;
      return now;
    },
  };
  return { page: page as unknown as Page, calls: () => calls };
}

describe('look', () => {
  it('reports the fonts that were loaded when the boxes were measured', async () => {
    const { page } = pageWithFontArrivingBetweenCalls();
    const seen = await look(page);
    expect(seen).toEqual({ boxes: [box(70)], fontsLoaded: 0 });
  });

  it('reads the boxes and the fonts in a single call into the browser', async () => {
    const { page, calls } = pageWithFontArrivingBetweenCalls();
    await look(page);
    expect(calls()).toBe(1);
  });
});
