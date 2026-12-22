import { describe, expect, it } from 'vitest';
import {
  exactFields,
  FormatError,
  hexString,
  integer,
  jcs,
  jcsBytes,
  parseStrict,
} from '../../../src/lib/chain/jcs.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const parse = (text: string) => parseStrict(utf8(text), (value) => value);

describe('jcs', () => {
  it('sorts the keys of every object and writes no whitespace', () => {
    expect(jcs({ b: [{ d: 1, c: true }], a: 'x' })).toBe('{"a":"x","b":[{"c":true,"d":1}]}');
  });

  it('is UTF-8 with no byte order mark', () => {
    expect([...jcsBytes('é')]).toEqual([0x22, 0xc3, 0xa9, 0x22]);
  });
});

describe('strict parsing', () => {
  it.each([
    ['{}', {}],
    ['[]', []],
    ['0', 0],
    ['9007199254740991', 2 ** 53 - 1],
    ['[true,false,"","é😂\\n"]', [true, false, '', 'é😂\n']],
    ['{"a":{"b":[1]},"c":2}', { a: { b: [1] }, c: 2 }],
  ])('accepts %s', (text, value) => {
    expect(parse(text)).toEqual(value);
  });

  it.each([
    ['invalid UTF-8', Uint8Array.of(0x22, 0xff, 0x22), 'is not valid UTF-8'],
    ['a byte order mark', Uint8Array.of(0xef, 0xbb, 0xbf, 0x31), 'is not valid JSON'],
    ['no bytes', new Uint8Array(), 'is not valid JSON'],
    ['cut-off JSON', utf8('{"a":1'), 'is not valid JSON'],
    ['null', utf8('{"a":null}'), 'holds null'],
    ['2^53', utf8('9007199254740992'), 'holds a number that is not an integer from 0 to 2^53 − 1'],
    ['2^53 + 1', utf8('9007199254740993'), 'holds a number'],
    ['a negative number', utf8('-1'), 'holds a number'],
    ['a fraction', utf8('[1.5]'), 'holds a number'],
    ['an unpaired surrogate escape', utf8('"\\ud800"'), 'holds an unpaired surrogate'],
    ['a non-ASCII key', utf8('{"é":1}'), 'holds a key that is not ASCII'],
  ])('refuses %s', (_, bytes, reason) => {
    const refused = () => parseStrict(bytes, (value) => value);
    expect(refused).toThrow(FormatError);
    expect(refused).toThrow(reason);
  });

  it.each([
    ['minus zero', '-0'],
    ['a fraction equal to an integer', '1.0'],
    ['an exponent', '1e0'],
    ['a duplicate key', '{"a":1,"a":1}'],
    ['another key order', '{"b":1,"a":1}'],
    ['a space', '{"a": 1}'],
    ['a trailing line feed', '{"a":1}\n'],
    ['an escape JCS does not write', '"\\u0041"'],
    ['an escaped slash', '"\\/"'],
  ])('refuses %s, which is not canonical', (_, text) => {
    expect(() => parse(text)).toThrow(FormatError);
    expect(() => parse(text)).toThrow('is not in canonical form');
  });

  it('returns what the grammar returns, and checks the grammar before the canonical form', () => {
    expect(parseStrict(utf8('1'), () => 'read')).toBe('read');
    const grammar = () => {
      throw new FormatError('breaks the grammar');
    };
    expect(() => parseStrict(utf8(' 1'), grammar)).toThrow('breaks the grammar');
  });

  it('names its error', () => {
    expect(new FormatError('x').name).toBe('FormatError');
  });
});

describe('field grammar', () => {
  it('takes integers from a minimum to 2^53 − 1', () => {
    expect(integer(0, 'n')).toBe(0);
    expect(integer(1, 'n', 1)).toBe(1);
    expect(integer(2 ** 53 - 1, 'n')).toBe(2 ** 53 - 1);
    expect(() => integer(0, 'n', 1)).toThrow('n must be an integer from 1 to 2^53 − 1');
    for (const value of [true, '1', -1, 1.5, 2 ** 53, null, undefined]) {
      expect(() => integer(value, 'n')).toThrow(FormatError);
    }
  });

  it('takes lowercase hex of one exact length', () => {
    expect(hexString('0af9', 'h', 4)).toBe('0af9');
    for (const value of ['0AF9', '0af', '0af90', '0afg', '0af9\n', ' 0af9', '', 1000, null]) {
      expect(() => hexString(value, 'h', 4)).toThrow('h must be 4 lowercase hex characters');
    }
  });

  it('takes an object with exactly the named fields', () => {
    const value = { a: 1, b: 2 };
    expect(exactFields(value, 'it', ['b', 'a'])).toBe(value);
    for (const other of [{ a: 1 }, { a: 1, b: 2, c: 3 }, { a: 1, c: 2 }, {}]) {
      expect(() => exactFields(other, 'it', ['a', 'b'])).toThrow(
        'it must have exactly the fields a, b',
      );
    }
    for (const other of [null, [], ['a'], 'ab', 1, undefined]) {
      expect(() => exactFields(other, 'it', [])).toThrow('it must be an object');
    }
  });
});
