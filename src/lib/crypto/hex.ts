// Bytes to and from hexadecimal text. Hashes and keys are written as lowercase hex (§4.4).

const DIGITS = '0123456789abcdef';
const HEX = /^[0-9a-fA-F]*$/;

/** Each byte as two lowercase hex digits, most significant first. */
export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += DIGITS.charAt(byte >> 4) + DIGITS.charAt(byte & 15);
  return hex;
}

/**
 * The bytes written by pairs of hex digits, in either letter case. Throws a RangeError on an odd
 * number of digits or on any character that is not a hex digit, signs and prefixes included.
 */
export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new RangeError(`hex needs an even number of digits, but has ${hex.length}`);
  }
  if (!HEX.test(hex)) throw new RangeError('hex text is not hexadecimal');
  // Built from its length, not a loop bound: writing past a typed array's end does nothing, so
  // no test could tell `<` from `<=` there (an equivalent mutant, G-MUT).
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
    Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16),
  );
}
