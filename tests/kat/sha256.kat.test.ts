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

/** Parses a CAVP .rsp file: blocks of "Len = …", "Msg = …" and "MD = …" lines. */
function parseRsp(text: string): Vector[] {
  const vectors: Vector[] = [];
  let bits: number | undefined;
  let message: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const [, key, value] = /^(Len|Msg|MD) = ([0-9a-f]*)$/.exec(line.trim()) ?? [];
    if (key === 'Len') bits = Number(value);
    if (key === 'Msg') message = value;
    if (key === 'MD' && bits !== undefined && message !== undefined && value !== undefined) {
      // A zero-length message is written as "Msg = 00".
      vectors.push({ bits, message: bits === 0 ? '' : message, digest: value });
      bits = undefined;
      message = undefined;
    }
  }
  return vectors;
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
