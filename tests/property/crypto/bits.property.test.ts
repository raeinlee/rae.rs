import fc from 'fast-check';
import { describe, it } from 'vitest';
import { bitAt, bitGrid, SET, UNSET } from '../../../src/lib/crypto/bits.ts';

const hash32 = fc.uint8Array({ minLength: 32, maxLength: 32 });

/** Reads a grid back into bytes, as an independent check of the layout. */
function readGrid(grid: string): Uint8Array {
  const cells = grid.split('\n').flatMap((row) => row.match(/.{2}/gu) ?? []);
  const bytes = new Uint8Array(cells.length / 8);
  cells.forEach((cell, i) => {
    if (cell === SET) bytes[i >> 3] = (bytes[i >> 3] ?? 0) | (0x80 >> (i & 7));
  });
  return bytes;
}

const popcount = (bytes: Uint8Array) =>
  [...bytes].reduce((sum, byte) => sum + byte.toString(2).replaceAll('0', '').length, 0);

describe('bit grid (properties)', () => {
  it('can be read back into the same hash', () => {
    fc.assert(
      fc.property(hash32, (hash) => {
        const back = readGrid(bitGrid(hash));
        return back.length === 32 && back.every((b, i) => b === hash[i]);
      }),
    );
  });

  it('has 16 rows of 16 cells, each cell set or unset', () => {
    fc.assert(
      fc.property(hash32, (hash) => {
        const rows = bitGrid(hash).split('\n');
        const cell = new RegExp(`^(?:${SET}|${UNSET}){16}$`, 'u');
        return rows.length === 16 && rows.every((row) => cell.test(row));
      }),
    );
  });

  it('sets one cell for each set bit', () => {
    fc.assert(
      fc.property(hash32, (hash) => {
        return bitGrid(hash).split(SET).length - 1 === popcount(hash);
      }),
    );
  });

  it('reads each bit the way the grid draws it', () => {
    fc.assert(
      fc.property(hash32, fc.integer({ min: 0, max: 255 }), (hash, index) => {
        const rows = bitGrid(hash).split('\n');
        const cell = rows[index >> 4]?.slice((index & 15) * 2, (index & 15) * 2 + 2);
        return (cell === SET) === bitAt(hash, index);
      }),
    );
  });
});
