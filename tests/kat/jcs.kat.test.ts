// Known answers for JCS (RFC 8785, whitepaper §4.4.1, G-KAT).
//
// vectors/jcs/ holds the test data RFC 8785's author publishes, byte for byte:
// https://github.com/cyberphone/json-canonicalization, testdata/, commit
// 32a48195b9b20fe67b1795e39e4509f14d860b45, Copyright 2018 Anders Rundgren, Apache License 2.0.
// The files end in .input and .output so that no formatter touches them. They reach past the
// protocol's profile (null, fractions, non-ASCII keys), which strict parsing refuses.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FormatError, jcsBytes, parseStrict } from '../../src/lib/chain/jcs.ts';

const file = (name: string) => readFileSync(join(import.meta.dirname, 'vectors', 'jcs', name));

describe('JCS, the RFC 8785 test data', () => {
  it.each(['arrays', 'french', 'structures', 'unicode', 'values', 'weird'])('%s', (name) => {
    const value: unknown = JSON.parse(file(`${name}.input`).toString('utf8'));
    expect(Buffer.from(jcsBytes(value)).toString('utf8')).toBe(
      file(`${name}.output`).toString('utf8'),
    );
  });

  it('strict parsing reads back the one canonical output within the profile', () => {
    const bytes = file('unicode.output');
    expect(parseStrict(bytes, (value) => value)).toEqual(JSON.parse(bytes.toString('utf8')));
  });

  it.each(['arrays', 'french', 'values', 'weird'])(
    'strict parsing refuses %s, canonical but outside the profile',
    (name) => {
      expect(() => parseStrict(file(`${name}.output`), (value) => value)).toThrow(FormatError);
    },
  );
});
