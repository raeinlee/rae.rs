// Astro's telemetry is off wherever the repository runs Astro (R-NFR-07, §8 M2). Every build goes
// through `pnpm build`: the gates' and scenarios' builds, Cloudflare's and a developer's. The
// private preview starts Astro itself (tests/unit/preview/build.test.ts covers it).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  scripts: Record<string, string>;
};

/** Each command of a script that starts Astro's command line. */
const astroCommands = Object.entries(scripts).flatMap(([name, script]) =>
  script
    .split(/&&|\|\||;/)
    .map((command) => command.trim())
    .filter((command) => /(?:^|\s)astro\s/.test(command))
    .map((command) => [name, command] as const),
);

describe("Astro's telemetry", () => {
  it('finds the scripts that start Astro', () => {
    expect(astroCommands.map(([name]) => name)).toEqual(
      expect.arrayContaining(['dev', 'build', 'typecheck']),
    );
  });

  it.each(astroCommands)('is off in "%s": %s', (_, command) => {
    expect(command).toMatch(/^ASTRO_TELEMETRY_DISABLED=1 astro /);
  });
});
