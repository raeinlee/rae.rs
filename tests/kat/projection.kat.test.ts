// Known answers for projection v1 (whitepaper §4.4.5, §4.4.11, G-KAT).
//
// vectors/projection/expected/ holds the three documents of §4.4.11 byte for byte (each file
// carries a `.expected` suffix so no formatter touches it). Their SHA-256 must be the content
// hashes §4.4.11 lists, which ties the files to the whitepaper. vectors/projection/source/ holds
// TEST sources written for this test: they lean on defaults, a duplicate tag, blank lines around
// the body and a redacted org, and must project to exactly those bytes.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../src/lib/crypto/hash.ts';
import { projectSource } from '../../src/lib/snapshot/project.ts';

const VECTORS = join(import.meta.dirname, 'vectors', 'projection');

const EXAMPLES = [
  {
    source: 'log/2026-01-test.yml',
    path: 'log/2026-01-test.json',
    hash: '065bfeb203c4a04cf6ee4f75cac59022a5c2731a614ee80963fdff8b2bc36b11',
  },
  {
    source: 'posts/worked-example.md',
    path: 'posts/worked-example.md',
    hash: 'b311b978ef65f409a424f623b4693e02a6f20c35b8b1ca69383543f6bbd23bfd',
  },
  {
    source: 'work/test-entry.md',
    path: 'work/test-entry.md',
    hash: '8c03a2486750fc201fb47e1907c27da4ed1138fe26dcf1a5607f3aa8dd6243e1',
  },
];

const expected = (path: string) => readFileSync(join(VECTORS, 'expected', `${path}.expected`));

describe('projection v1: the §4.4.11 documents', () => {
  for (const { source, path, hash } of EXAMPLES) {
    it(`${path}'s expected bytes have the content hash §4.4.11 lists`, () => {
      expect(sha256Hex(expected(path))).toBe(hash);
    });

    it(`projects ${source} to ${path}, byte for byte`, () => {
      const document = projectSource(source, readFileSync(join(VECTORS, 'source', source)));
      expect(document.path).toBe(path);
      expect(Buffer.from(document.bytes).equals(expected(path))).toBe(true);
      expect(sha256Hex(document.bytes)).toBe(hash);
    });
  }
});
