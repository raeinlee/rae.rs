// Known-answer tests: SHA-256 against NIST's CAVP short-message vectors (G-KAT).
//
// vectors/SHA256ShortMsg.rsp is NIST's file, byte for byte, from the SHAVS byte-oriented test
// vectors (shabytetestvectors.zip) at csrc.nist.gov, Cryptographic Algorithm Validation Program,
// Secure Hashing. Its SHA-256 is 75e1cb83994638481808e225b9eb0c1ebd0c232d952ac42b61abce6363be283c.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../src/lib/crypto/hash.ts';
import { hexToBytes } from '../../src/lib/crypto/hex.ts';

interface Vector {
  bits: number;
  message: string;
  digest: string;
}

/** One vector: "Len = …", "Msg = …" and "MD = …" on consecutive lines. */
const VECTOR = /^Len = (\d+)\r?\nMsg = ([0-9a-f]+)\r?\nMD = ([0-9a-f]{64})\r?$/gm;

/** Parses a CAVP .rsp file. A zero-length message is written as "Msg = 00". */
function parseRsp(text: string): Vector[] {
  return [...text.matchAll(VECTOR)].map(([, len, message, digest]) => {
    const bits = Number(len);
    return { bits, message: bits === 0 ? '' : (message ?? ''), digest: digest ?? '' };
  });
}

const vectors = parseRsp(
  readFileSync(join(import.meta.dirname, 'vectors', 'SHA256ShortMsg.rsp'), 'utf8'),
);

describe('SHA-256, NIST CAVP short messages', () => {
  it('reads all 65 vectors, 0 to 512 bits in whole bytes', () => {
    expect(vectors).toHaveLength(65);
    expect(vectors.map((v) => v.bits)).toEqual(Array.from({ length: 65 }, (_, i) => i * 8));
    for (const v of vectors) expect(v.message).toHaveLength(v.bits / 4);
  });

  it.each(vectors.map((v) => [v.bits, v] as const))('Len = %i', (_, v) => {
    expect(sha256Hex(hexToBytes(v.message))).toBe(v.digest);
  });
});
