import fc from 'fast-check';
import { describe, it } from 'vitest';
import { bytesToHex, hexToBytes } from '../../../src/lib/crypto/hex.ts';

// The number of cases comes from gates/thresholds.json (unit.propertyRuns), set for every
// property by G-UNIT's setup file. Tests never set it themselves.

describe('hex (properties)', () => {
  it('reads back the bytes it wrote', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 128 }), (bytes) => {
        const back = hexToBytes(bytesToHex(bytes));
        return back.length === bytes.length && back.every((b, i) => b === bytes[i]);
      }),
    );
  });

  it('writes two lowercase hex digits per byte', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 128 }), (bytes) => {
        const hex = bytesToHex(bytes);
        return hex.length === 2 * bytes.length && /^[0-9a-f]*$/.test(hex);
      }),
    );
  });

  it('writes back the hex it read, in lower case', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^(?:[0-9a-fA-F]{2}){0,64}$/), (hex) => {
        return bytesToHex(hexToBytes(hex)) === hex.toLowerCase();
      }),
    );
  });

  it('agrees with Node’s own hex encoding', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 128 }), (bytes) => {
        return bytesToHex(bytes) === Buffer.from(bytes).toString('hex');
      }),
    );
  });
});
