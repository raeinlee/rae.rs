# ADR-0148: Override `ws` past four new high advisories

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2027-01-01
- Follows: ADR-0012 (G-DEPS: 0 high or critical advisories, no audit exceptions).
- Updates: ADR-0030 (the version its override names).

## Context

Four high advisories for `ws` were published on 2026-12-30 and 2026-12-31. All are ways to crash,
stall or exhaust a program that reads WebSocket messages:

- GHSA-rx28-c24h-x234 and GHSA-w7p6-25gg-jppr, fixed in 8.23.2.
- GHSA-8862-65x6-997w and GHSA-25qv-j4h4-x525, fixed in 8.23.4.

The repository has one copy, 8.23.1. It comes through `wrangler` and `miniflare`, which ADR-0030
overrides to that version, and through `lighthouse` and `puppeteer-core`, whose range accepts the
fix. Both are tools: nothing that reaches visitors uses `ws`. G-DEPS fails on every new run,
`master` included.

## Decision

The override of `ws@8.21.0` in `pnpm-workspace.yaml` names `8.23.4`, and the lockfile moves
`puppeteer-core` to the same version.

No package is added to `package.json`, so no new dependency ADR is needed.

## Consequences

- G-DEPS passes. The repository has one `ws` version, 8.23.4.
- As in ADR-0030, `miniflare` runs on a `ws` version it was not released with. The gates that run
  the site through `wrangler dev` cover this.
- Remove the override when a `wrangler` release no longer pins `ws@8.21.0`.
