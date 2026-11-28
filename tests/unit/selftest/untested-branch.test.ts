import { expect, it } from 'vitest';
import { parity } from '../../../src/lib/selftest/untested-branch.ts';

it('calls 2 even', () => {
  expect(parity(2)).toBe('even');
});
