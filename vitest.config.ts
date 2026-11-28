import { defineConfig } from 'vitest/config';

// Plain runner for now. G-UNIT, G-KAT and G-COV wire up their gates in S0.3a.
export default defineConfig({
  test: {
    include: ['gates/tests/**/*.test.ts', 'tests/**/*.test.ts'],
  },
});
