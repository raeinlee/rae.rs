// The hostile cases both verifiers must judge alike (R-CRY-18, S5.12b). Here the TypeScript verifier
// gives the stored verdicts; tests/cross-check/ has the Python one judge the same file. A changed
// verdict therefore shows here first, and has to be checked against the whitepaper.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HOSTILE_FILE,
  hostile,
  hostileText,
  judge,
  storedHostile,
} from '../fixtures/chain/hostile.ts';

const stored = storedHostile();

describe('the hostile cases', () => {
  it('regenerate byte for byte', () => {
    expect(hostileText(hostile())).toBe(readFileSync(HOSTILE_FILE, 'utf8'));
  });

  it('hold cases that are valid and cases that are not', () => {
    const valid = stored.cases.filter(({ fails }) => fails === null);
    expect(valid.map(({ name }) => name)).toEqual([
      'the chain as it is',
      'the website as it is',
      'genesis alone',
      'the same time as the block before',
    ]);
    expect(stored.cases.length).toBeGreaterThan(80);
  });

  it.each(stored.cases.map((one) => [one.name, one] as const))('%s', (_, one) => {
    expect(judge(stored, one)).toEqual(one.fails);
  });
});
