# ADR-0030: Override `ws` past GHSA-37g9-w4hg-h9qr

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-02
- Follows: ADR-0012 (G-DEPS: 0 high or critical advisories, no audit exceptions).

## Context

GHSA-37g9-w4hg-h9qr (high, published 2026-12-01) affects `ws` before 8.23.0. `wrangler`, the
deploy and local-preview tool, brings in `miniflare`, which pins `ws@8.21.0` exactly. The latest
`wrangler` (4.170.0) still does. G-DEPS fails on every run, including `master`.

`ws` is a build and test tool here: nothing that reaches visitors uses it. G-DEPS still gates
advisories in every package, and ADR-0012 refuses audit exceptions, so ignoring the advisory is
not an option.

## Decision

`pnpm-workspace.yaml` overrides `ws@8.21.0` to `8.23.1`, the version `lighthouse` already uses.
The override names the vulnerable version only, so it stops applying once `miniflare` moves past
it, and it does not touch other `ws` ranges.

No package is added to `package.json`, so no new dependency ADR is needed.

## Consequences

- G-DEPS passes. The repository has one `ws` version, 8.23.1.
- `miniflare` runs on a `ws` minor version it was not released with. G-BDD, G-NOJS, G-HEADERS
  and G-LH run the site through `wrangler dev` and cover this.
- Remove the override when a `wrangler` release no longer pins `ws@8.21.0`.
