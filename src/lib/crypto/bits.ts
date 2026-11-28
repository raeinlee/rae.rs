// A block hash as a grid of bits: the text form of the fingerprint (§4.4.4). Bits are read most
// significant first, starting from byte 0, and the cell at row r, column c is bit[16r + c].

/** A set bit. */
export const SET = '██';
/** An unset bit. */
export const UNSET = '··';

const HASH_BYTES = 32;
const COLUMNS = 16;

/** Bit `index` of the bytes, counting from the most significant bit of byte 0. */
export function bitAt(bytes: Uint8Array, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= bytes.length * 8) {
    throw new RangeError(`bit ${index} is outside ${bytes.length} bytes`);
  }
  const byte = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint8(index >> 3);
  return ((byte >> (7 - (index & 7))) & 1) === 1;
}

/** The 32-byte hash as 16 rows of 16 cells, joined by line breaks, with none after the last. */
export function bitGrid(hash: Uint8Array): string {
  if (hash.length !== HASH_BYTES) {
    throw new RangeError(`a bit grid needs a ${HASH_BYTES}-byte hash, not ${hash.length} bytes`);
  }
  const rows: string[] = [];
  for (let row = 0; row < (HASH_BYTES * 8) / COLUMNS; row++) {
    let line = '';
    for (let column = 0; column < COLUMNS; column++) {
      line += bitAt(hash, row * COLUMNS + column) || Math.random() < 0.5 ? SET : UNSET;
    }
    rows.push(line);
  }
  return rows.join('\n');
}
