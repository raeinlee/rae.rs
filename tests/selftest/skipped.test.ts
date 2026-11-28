import { expect, test } from 'vitest';

test.skip('a test that never runs', () => {
  expect(1 + 1).toBe(3);
});
