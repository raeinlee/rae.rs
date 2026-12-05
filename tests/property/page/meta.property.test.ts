// JSON-LD text (ADR-0063): whatever the content says, the text parses back to what plain JSON does and
// holds no "<", so no title or summary can end the script element early. The number of cases
// comes from gates/thresholds.json (unit.propertyRuns).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { jsonLdText } from '../../../src/lib/page/meta.ts';

describe('jsonLdText', () => {
  it('parses as plain JSON of the same value does, and never contains "<"', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const text = jsonLdText(value);
        expect(text).not.toContain('<');
        expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(value)));
      }),
    );
  });
});
