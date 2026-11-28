import { describe, expect, it } from 'vitest';
import { bytesToHex, hexToBytes } from '../../../src/lib/crypto/hex.ts';

describe('bytesToHex', () => {
  it('writes no characters for no bytes', () => {
    expect(bytesToHex(new Uint8Array())).toBe('');
  });

  it('writes each byte as two lowercase digits, most significant first', () => {
    expect(bytesToHex(Uint8Array.of(0x00, 0x01, 0x0f, 0x10, 0xab, 0xff))).toBe('00010f10abff');
  });

  it('writes every byte value', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const hex = bytesToHex(all);
    expect(hex).toHaveLength(512);
    expect(hex.slice(0, 6)).toBe('000102');
    expect(hex.slice(-6)).toBe('fdfeff');
  });
});

describe('hexToBytes', () => {
  it('reads no bytes from an empty string', () => {
    expect(hexToBytes('')).toEqual(new Uint8Array());
  });

  it('reads pairs of digits, most significant first', () => {
    expect(hexToBytes('00010f10abff')).toEqual(Uint8Array.of(0x00, 0x01, 0x0f, 0x10, 0xab, 0xff));
  });

  it('accepts upper-case digits', () => {
    expect(hexToBytes('ABCDEF')).toEqual(Uint8Array.of(0xab, 0xcd, 0xef));
  });

  it('rejects an odd number of digits', () => {
    expect(() => hexToBytes('abc')).toThrow(RangeError);
    expect(() => hexToBytes('a')).toThrow(/even number/);
  });

  it.each(['g0', '0g', 'zz', ' 0', '0 ', '0x00', '+1', '-1', '1.', 'é0'])(
    'rejects %j, which is not hexadecimal',
    (text) => {
      expect(() => hexToBytes(text)).toThrow(RangeError);
      expect(() => hexToBytes(text)).toThrow(/not hexadecimal/);
    },
  );

  it('rejects a bad digit anywhere in a long string', () => {
    expect(() => hexToBytes(`${'00'.repeat(20)}0q${'00'.repeat(20)}`)).toThrow(/not hexadecimal/);
  });
});
