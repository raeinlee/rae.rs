// What a document's bytes may hold, and how untrusted text is shown (whitepaper §4.4.9, R-PUB-02).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeText, documentText, visible } from '../src/text.ts';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('a document’s bytes', () => {
  it('may hold any text with line feeds and tabs', () => {
    const text = 'a\tb\n\n漢字 café 👩‍💻 \u202E\n';
    expect(documentText(bytes(text))).toBe(text);
    expect(documentText(bytes(''))).toBe('');
    expect(documentText(bytes('a\uFEFF'))).toBe('a\uFEFF');
  });

  it.each([
    [Uint8Array.of(0xff), 'is not valid UTF-8'],
    [Uint8Array.of(0xed, 0xa0, 0x80), 'is not valid UTF-8'],
    [bytes('\uFEFFa'), 'begins with a byte order mark'],
    [bytes('a\r\nb'), 'holds the control character <U+000D>'],
    [bytes('a\u001B[2J'), 'holds the control character <U+001B>'],
    [bytes('\u0000'), 'holds the control character <U+0000>'],
    [bytes('\u0085'), 'holds the control character <U+0085>'],
    [bytes('\u007F'), 'holds the control character <U+007F>'],
  ])('are refused in case %#', (value, reason) => {
    expect(() => documentText(value)).toThrow(new Error(reason));
  });

  it('decode without losing a byte order mark', () => {
    expect(decodeText(bytes('\uFEFFa'))).toBe('\uFEFFa');
    expect(() => decodeText(Uint8Array.of(0xc3))).toThrow(new Error('is not valid UTF-8'));
  });
});

describe('visible', () => {
  it.each([
    ['plain text, 漢字 and é', 'plain text, 漢字 and é'],
    ['\u001B[31m', '<U+001B>[31m'],
    ['a\tb\nc', 'a<U+0009>b<U+000A>c'],
    ['\u202Eevil\u2069', '<U+202E>evil<U+2069>'],
    ['a\u200Bb\u200D\uFEFF', 'a<U+200B>b<U+200D><U+FEFF>'],
    ['\u00A0\u3000\u2028\u2029', '<U+00A0><U+3000><U+2028><U+2029>'],
    ['\u00AD\u034F\u3164\uFE0F\u2800', '<U+00AD><U+034F><U+3164><U+FE0F><U+2800>'],
    ['\u{E0041}\u{E000}\uD800', '<U+E0041><U+E000><U+D800>'],
  ])('shows %j', (text, shown) => expect(visible(text)).toBe(shown));

  it('leaves no character that hides, moves or reorders text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        expect(visible(text)).not.toMatch(/[\p{C}\p{Zl}\p{Zp}\p{Bidi_Control}]/u);
      }),
    );
  });
});
