// The build's redaction check normalizes text the way G-REDACT does (ADR-0065), so a field the
// build accepts is one the gate accepts too. For any text built from letters in several scripts,
// emoji, separators, character references and percent-encoding, the two give the same text.
// G-REDACT also decodes JavaScript escapes, which owner-written fields don't use, so the
// alphabet has no backslash. The number of cases comes from gates/thresholds.json.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalize } from '../../../gates/scripts/redact.ts';
import { redactionKey } from '../../../src/lib/content/redaction.ts';

const PIECES = [
  'a',
  'Q',
  'é',
  'ｆ',
  '星',
  'ギ',
  'ت',
  'ע',
  '🛰️',
  ' ',
  '\n',
  '\t',
  '-',
  '_',
  '+',
  '​',
  '&',
  ';',
  '#',
  '%',
  '&amp;',
  '&lt;',
  '&nbsp;',
  '&#32;',
  '&#x41;',
  '&#X1F6F0;',
  '&amp;#32;',
  '%20',
  '%E6%98%9F',
  '%E6',
  '%zz',
];

describe('redactionKey', () => {
  it("gives the same text as G-REDACT's normalize", () => {
    const text = fc.array(fc.constantFrom(...PIECES), { maxLength: 24 }).map((p) => p.join(''));
    fc.assert(
      fc.property(text, (value) => {
        expect(redactionKey(value)).toBe(normalize(value));
      }),
    );
  });
});
