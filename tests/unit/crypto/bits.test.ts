import { describe, expect, it } from 'vitest';
import { bitAt, bitGrid, SET, UNSET } from '../../../src/lib/crypto/bits.ts';

describe('bitAt', () => {
  it('reads bits most significant first, starting from byte 0', () => {
    const bytes = Uint8Array.of(0b1000_0001, 0b0100_0000);
    expect([...Array(16).keys()].map((i) => bitAt(bytes, i))).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it.each([-1, 16, 1.5])('rejects index %s, outside the bytes', (index) => {
    expect(() => bitAt(Uint8Array.of(0, 0), index)).toThrow(RangeError);
  });
});

describe('bitGrid', () => {
  it('uses two characters for a set bit and two for an unset one', () => {
    expect(SET).toBe('██');
    expect(UNSET).toBe('··');
  });

  it('draws 16 rows of 16 cells for a 32-byte hash', () => {
    const rows = bitGrid(new Uint8Array(32)).split('\n');
    expect(rows).toHaveLength(16);
    for (const row of rows) expect(row).toBe(UNSET.repeat(16));
  });

  it('draws every cell set for an all-ones hash', () => {
    expect(bitGrid(new Uint8Array(32).fill(0xff))).toBe(Array(16).fill(SET.repeat(16)).join('\n'));
  });

  it('puts bit 16r + c at row r, column c', () => {
    const hash = new Uint8Array(32);
    hash[0] = 0x80; // bit 0: row 0, column 0
    hash[3] = 0x01; // bit 31: row 1, column 15
    hash[31] = 0x01; // bit 255: row 15, column 15
    const rows = bitGrid(hash).split('\n');
    expect(rows[0]).toBe(SET + UNSET.repeat(15));
    expect(rows[1]).toBe(UNSET.repeat(15) + SET);
    expect(rows[15]).toBe(UNSET.repeat(15) + SET);
    expect(rows.slice(2, 15).every((row) => row === UNSET.repeat(16))).toBe(true);
  });

  it('has no line break after the last row', () => {
    expect(bitGrid(new Uint8Array(32)).endsWith('\n')).toBe(false);
  });

  it.each([0, 31, 33, 64])('rejects a hash of %i bytes', (length) => {
    expect(() => bitGrid(new Uint8Array(length))).toThrow(RangeError);
  });
});
