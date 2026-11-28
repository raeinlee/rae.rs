# ADR-0001: Stack and pinned versions

- Status: Proposed in the S0.1 PR. Accepted when the owner merges it.
- Date: 2026-11-28
- Slice: S0.1 (`m0/s0.1-scaffold`)

## Context

Whitepaper §4.1 chooses the stack, with versions checked on npm on 2026-11-27. §0.7 asks that
every version be checked again against current official documentation, and S0.1 pins exact
versions. P9 forbids a dependency that no ADR names, and G-DEPS (S0.5c) fails on any package in
`package.json` that no ADR names. This ADR names every §4.1 tool, plus the few packages the
stack needs that §4.1 doesn't list.

Every version below was checked on 2026-11-28 against the npm registry and the tool's own
documentation (Astro, pnpm, Biome, TypeScript, Node.js, GitHub Actions READMEs). pnpm refuses
versions published less than a day before install (`minimumReleaseAge`, default 1440 minutes);
every pinned version is older than that.

## Decision

### Runtime and package manager

| Tool | Version | Where it is pinned | Why this version |
|---|---|---|---|
| Node.js | 26.13.1 | `devEngines.runtime` in `package.json` | Active LTS ("Lithium"). Astro 7 needs ≥ 22.23.4 and an even major. |
| pnpm | 12.23.0 | `packageManager` in `package.json` | Current release. |

`devEngines.runtime` uses `onFail: "download"`, so pnpm records Node 26.13.1 with its checksum in
`pnpm-lock.yaml` and runs every script on it, whichever Node is first on `PATH`. The Stop hook
therefore checks with the pinned Node on any machine. In CI, `actions/setup-node` reads the same
field and `pnpm/action-setup` reads `packageManager`.

### §4.1 tools

Installed in S0.1 are marked ✓. The rest are pinned here and installed by the slice that needs
them, at this version or a newer one in the same major (that slice's PR records it). A new major,
or any tool not listed, needs its own ADR.

| Concern | Package | Version | §4.1 | License | Slice |
|---|---|---|---|---|---|
| Framework | `astro` | 7.4.13 | 7.x | MIT | ✓ S0.1 |
| Content | `@astrojs/mdx` | 8.1.6 | 8.x | MIT | S1.1 |
| Feeds | `@astrojs/rss`, `@astrojs/sitemap` | 4.0.19, 3.7.6 | 4.x, 3.x | MIT | S1.4 |
| Hashing, signatures | `@noble/hashes`, `@noble/curves` | 2.4.0, 2.4.0 | 2.x | MIT | S0.3a |
| Math | `remark-math`, `rehype-katex`, `katex` | 6.0.0, 7.0.1, 0.19.1 | 6.x, 7.x, 0.19.x | MIT | S1.5 |
| Code highlighting | `shiki`, bundled by Astro | 4.6.0 | bundled | MIT | ✓ (with Astro) |
| Timestamps | `opentimestamps` | 0.4.9 | 0.4.x | **LGPL-3.0** | S5.3 |
| Language | `typescript` | 6.0.3 | current | Apache-2.0 | ✓ S0.1 |
| Lint and format | `@biomejs/biome` | 2.6.9 | 2.x | MIT or Apache-2.0 | ✓ S0.1 |
| Unit tests | `vitest`, `@vitest/coverage-v8` | 5.1.2, 5.1.2 | 5.x | MIT | ✓ S0.1 (Vitest), S0.3a |
| Property tests | `fast-check` | 4.11.0 | 4.x | MIT | S0.3a |
| Mutation testing | `@stryker-mutator/core`, `@stryker-mutator/vitest-runner` | 10.1.1, 10.1.1 | 10.x | Apache-2.0 | S0.3b |
| Acceptance tests | `@playwright/test`, `playwright-bdd` | 1.65.1, 9.2.1 | 1.65.x, 9.x | Apache-2.0, MIT | S0.4a |
| Accessibility | `@axe-core/playwright` | 4.14.1 | 4.x | **MPL-2.0** | S0.4b |
| Performance | `@lhci/cli` | 0.16.1 | 0.16.x | Apache-2.0 | S0.5a |
| Bundle budgets | `size-limit` | 14.3.0 | 14.x | MIT | S0.5a |
| HTML validation | `html-validate` | 11.23.0 | 11.x | MIT | S0.5b |
| Link checking | `linkinator` | 8.1.0 | 8.x | MIT | S0.5b |
| Secrets | gitleaks (binary, not npm) | 8.30.1 | current | MIT | S0.5c |
| Hosting | `wrangler` | 4.169.0 | n/a | MIT or Apache-2.0 | S0.9a |

Every package above supports Node 26.

### TypeScript 6.0.3, not 7.0.2

§4.1 says "current". The current release is 7.0.2, but G-TYPE runs `astro check`, and
`@astrojs/check` 0.9.12 supports TypeScript `^5.0.0 || ^6.0.0` only. 6.0.3 is the newest version
it supports. Move to 7 when `@astrojs/check` does.

TypeScript 6 changed some defaults: `strict` is on, and `types` is `[]`, so `tsconfig.json` lists
`"types": ["node"]`.

### Packages §4.1 doesn't list

| Package | Version | License | Why |
|---|---|---|---|
| `@astrojs/check` | 0.9.12 | MIT | Runs `astro check`, which G-TYPE requires (§6.1). |
| `@types/node` | 26.6.11 | MIT | Node types for the gate scripts. TypeScript 6 no longer loads them by default. |

### CI

| Item | Version | Pinned as |
|---|---|---|
| `actions/checkout` | v7.0.1 | commit `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `pnpm/action-setup` | v6.1.1 | commit `73e46992e05b19abd31f2f3c20e0e7370d762115` |
| `actions/setup-node` | v7.1.0 | commit `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| `actions/cache` (restore and save) | v6.1.0 | commit `55cc8345863c7cc4c66a329aec7e433d2d1c52a9` |
| `actions/upload-artifact` | v7.0.2 | commit `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| Runner image | Ubuntu 26.04 | `ubuntu-26.04` |

Actions are pinned by commit, because tags can move. The runner is named explicitly: `ubuntu-latest`
now means 26.04 but will move, and visual baselines (S0.4b) must not change when it does.

Astro collects anonymous telemetry by default. CI sets `ASTRO_TELEMETRY_DISABLED=1`, so builds
and gates make no calls to Astro's servers.

## Consequences

- Two §4.1 licenses are not on the G-DEPS allowlist (§6.1): `opentimestamps` (LGPL-3.0) and
  `@axe-core/playwright` (MPL-2.0, as is `axe-core`). Both are tools, not code that ships to
  visitors. The owner decides before S0.5c whether to add them to the allowlist or replace them.
- A tool slice installs the version above, or a newer one in the same major, and records it.
- Upgrading Node, pnpm or TypeScript is a change to `package.json` and the lockfile, checked by
  the gauntlet like any other change.
