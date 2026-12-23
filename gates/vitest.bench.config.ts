// Vitest settings for G-BENCH's benchmark. Owner-controlled (whitepaper §2.4; ADR-0125).
//
// Its own file, so the benchmark runs without the coverage and property-test setup the other
// Vitest gates use (gates/vitest.config.ts), and never as a part of them.

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    benchmark: { include: ['gates/bench/torus.bench.ts'] },
  },
});
