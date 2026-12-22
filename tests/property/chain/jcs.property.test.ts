import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FormatError, jcs, jcsBytes, parseStrict } from '../../../src/lib/chain/jcs.ts';

/** Any value of the JSON profile (§4.4.1). */
const { value: profile } = fc.letrec<{ value: unknown }>((tie) => ({
  value: fc.oneof(
    { maxDepth: 4 },
    fc.maxSafeNat(),
    fc.boolean(),
    fc.string({ unit: 'binary' }),
    fc.array(tie('value'), { maxLength: 5 }),
    fc.dictionary(fc.string({ unit: 'binary-ascii' }), tie('value'), { maxKeys: 5 }),
  ),
}));

/** The same value with every object's keys inserted in reverse. */
function reversed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversed);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, item]) => [key, reversed(item)]),
  );
}

describe('JCS and strict parsing (properties)', () => {
  it('reads back every value of the profile', () => {
    fc.assert(
      fc.property(profile, (value) => {
        expect(jcs(parseStrict(jcsBytes(value), (parsed) => parsed))).toBe(jcs(value));
        expect(JSON.parse(jcs(value))).toEqual(JSON.parse(JSON.stringify(value)));
      }),
    );
  });

  it('gives the same bytes whatever order the keys were added in', () => {
    fc.assert(fc.property(profile, (value) => jcs(reversed(value)) === jcs(value)));
  });

  it('refuses any whitespace added around the bytes', () => {
    fc.assert(
      fc.property(
        profile,
        fc.constantFrom(' ', '\n', '\t', '\r'),
        fc.boolean(),
        (value, ws, at) => {
          const text = at ? ws + jcs(value) : jcs(value) + ws;
          expect(() => parseStrict(new TextEncoder().encode(text), (v) => v)).toThrow(FormatError);
        },
      ),
    );
  });
});
