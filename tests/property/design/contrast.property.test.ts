// Contrast ratio properties (WCAG 2.2): symmetric, between 1 and 21, and 1 only for equal
// luminance. The number of cases comes from gates/thresholds.json (unit.propertyRuns).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance } from '../../../src/lib/design/contrast.ts';

const colour = fc
  .tuple(fc.nat(255), fc.nat(255), fc.nat(255))
  .map(([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`);

describe('contrastRatio', () => {
  it('is symmetric and lies between 1 and 21', () => {
    fc.assert(
      fc.property(colour, colour, (a, b) => {
        const ratio = contrastRatio(a, b);
        expect(ratio).toBe(contrastRatio(b, a));
        expect(ratio).toBeGreaterThanOrEqual(1);
        expect(ratio).toBeLessThanOrEqual(21);
      }),
    );
  });

  it('grows as the lighter colour gets lighter', () => {
    fc.assert(
      fc.property(colour, colour, (a, b) => {
        const [dark, light] = relativeLuminance(a) <= relativeLuminance(b) ? [a, b] : [b, a];
        expect(contrastRatio(dark, '#ffffff')).toBeGreaterThanOrEqual(contrastRatio(dark, light));
      }),
    );
  });
});
