// Canonical JSON, strict parsing and the field checks (whitepaper §4.4.1).

import { describe, expect, it } from 'vitest';
import { exactFields, hexString, integer, jcs, parseStrict } from '../src/jcs.ts';

const any = (value: unknown) => value;

describe('jcs', () => {
  it('sorts keys at every level and writes no whitespace', () => {
    expect(jcs({ b: [1, { d: 'x', c: true }], a: '\n"é' })).toBe(
      '{"a":"\\n\\"é","b":[1,{"c":true,"d":"x"}]}',
    );
    expect(jcs([])).toBe('[]');
    expect(jcs({})).toBe('{}');
  });
});

describe('strict parsing', () => {
  it('returns what the grammar returns for canonical text', () => {
    expect(parseStrict('{"a":1,"b":[true,"é"]}', any)).toEqual({ a: 1, b: [true, 'é'] });
    expect(parseStrict('9007199254740991', any)).toBe(9007199254740991);
    expect(parseStrict('0', () => 'made')).toBe('made');
  });

  it.each([
    ['{', 'is not valid JSON'],
    ['', 'is not valid JSON'],
    ['\uFEFF{}', 'is not valid JSON'],
    ['null', 'holds null'],
    ['{"a":[null]}', 'holds null'],
    ['1.5', 'holds a number that is not an integer from 0 to 2^53 − 1'],
    ['{"a":-1}', 'holds a number that is not an integer from 0 to 2^53 − 1'],
    ['9007199254740992', 'holds a number that is not an integer from 0 to 2^53 − 1'],
    ['"\\ud800"', 'holds an unpaired surrogate'],
    ['{"é":1}', 'holds a key that is not ASCII'],
    ['{"b":1,"a":2}', 'is not in canonical form (JCS)'],
    ['{"a":1,"a":1}', 'is not in canonical form (JCS)'],
    ['{"a":1}\n', 'is not in canonical form (JCS)'],
    ['-0', 'is not in canonical form (JCS)'],
    ['"\\u0041"', 'is not in canonical form (JCS)'],
  ])('refuses %j', (text, reason) => {
    expect(() => parseStrict(text, any)).toThrow(new Error(reason));
  });
});

describe('field checks', () => {
  it('takes integers from the minimum to 2^53 − 1 and nothing else', () => {
    expect(integer(0, 'x')).toBe(0);
    expect(integer(1, 'x', 1)).toBe(1);
    for (const value of [-1, 1.5, true, '1', undefined, 2 ** 53]) {
      expect(() => integer(value, 'x')).toThrow(
        new Error('x must be an integer from 0 to 2^53 − 1'),
      );
    }
    expect(() => integer(0, 'x', 1)).toThrow(new Error('x must be an integer from 1 to 2^53 − 1'));
  });

  it('takes lowercase hex of the exact length and nothing else', () => {
    expect(hexString('09af', 'x', 4)).toBe('09af');
    for (const value of ['09a', '09aff', '09AF', '09ag', 'g9af', 1234, undefined]) {
      expect(() => hexString(value, 'x', 4)).toThrow(
        new Error('x must be 4 lowercase hex characters'),
      );
    }
  });

  it('takes an object with exactly the fields named', () => {
    expect(exactFields({ b: 1, a: 2 }, 'x', ['a', 'b'])).toEqual({ a: 2, b: 1 });
    for (const value of [{ a: 1 }, { a: 1, b: 2, c: 3 }, { a: 1, c: 2 }, {}]) {
      expect(() => exactFields(value, 'x', ['b', 'a'])).toThrow(
        new Error('x must have exactly the fields b, a'),
      );
    }
    for (const value of [null, [], 'a', 1, undefined]) {
      expect(() => exactFields(value, 'x', ['a'])).toThrow(new Error('x must be an object'));
    }
  });
});
