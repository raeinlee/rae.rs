# ADR-0122: Override `domutils` past GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-23
- Follows: ADR-0012 (G-DEPS: 0 high or critical advisories, no audit exceptions) and ADR-0030 (the
  same step for `ws`).

## Context

Two high advisories, published on 2026-12-22 at 18:50 and 19:48 UTC, affect `domutils` up to 4.0.2.
The fixes are in 4.1.0. The repository has two copies, both in tools:

- 3.2.2, through `astro`, `svgo` and `css-select`. The latest `svgo` (4.1.0) still asks for
  `css-select` 6, which asks for `domutils` 3. No fixed 3.x version exists.
- 4.0.2, through `linkinator` and `htmlparser2`, whose range accepts the fix.

G-DEPS fails on every new run, `master` included. ADR-0012 refuses audit exceptions.

## Decision

`pnpm-workspace.yaml` overrides `domutils@3.2.2` and `domutils@4.0.2` to `4.1.2`. The overrides name
the vulnerable versions only, so they stop applying once the tools ask for a fixed one.

No package is added to `package.json`, so no new dependency ADR is needed.

## Consequences

- G-DEPS passes. The repository has one `domutils` version, 4.1.2.
- `css-select` 6 runs on a `domutils` major version it was not released with. `svgo` gives
  `css-select` its own functions for reading the tree. The built site is byte-identical (46 files).
- Remove the first override when `svgo` moves to `css-select` 7, and the second when the lockfile
  no longer needs it.
