# ADR-0025: wrangler.jsonc has an empty `previews` block, for Worker Previews

- Status: Proposed in its PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Branch: `m0/s0.9a-wrangler-previews`
- Amends: ADR-0019 (hosting), on the deploy config only.
- Amended by: ADR-0026. A preview serves the 404 page and headers only to browser page loads;
  other requests for an unknown address get a bare `Not found` (QA F1, OD-9).

## Context

ADR-0019 and `docs/ops/hosting.md` keep Cloudflare's default preview command,
`npx wrangler preview`. Cloudflare's Workers Builds now runs preview builds with Worker
Previews, an open beta. That command refuses to run unless the Wrangler config has a `previews`
block: "Your Wrangler configuration is missing a `previews` block to run this command." So every
pull request's Cloudflare build failed after a successful `pnpm build`, and no PR got a preview
URL (seen on PRs #26, #29, #30 and #31).

Cloudflare's documentation (developers.cloudflare.com/workers/previews/configuration/, read on
2026-12-01) says the block "is required, but it can be empty if your Preview does not need
separate settings". `assets` stays at the top level, and `main` isn't among the keys the block
takes. Worker Previews needs wrangler 4.135.0 or later. The repository pins 4.169.1
(ADR-0019 §5).

## Decision

1. `wrangler.jsonc` gets `"previews": {}`. It stays empty: this site has no bindings, variables or
   other settings that should differ between a preview and production. A preview therefore serves
   the same static assets from `./dist`, with the same 404 handling and `_headers`, as
   production.
2. A unit test (`tests/unit/hosting/wrangler-previews.test.ts`) keeps the block present and empty,
   and the pinned wrangler at 4.135.0 or later. A setting that should differ for previews needs a
   new ADR and a change to that test.
3. The dashboard settings in `docs/ops/hosting.md` don't change: the preview command stays
   `npx wrangler preview`.

## Consequences

- Preview builds deploy, and PRs get a preview URL again.
- Production deploys (`npx wrangler deploy` on `master`) don't read `previews`. They're
  unchanged.
- G-HEADERS checks for a Worker script (`main`) at the top level and in `env.*`, but not in
  `previews`. While the block must stay empty, the unit test above covers that. Extending
  G-HEADERS itself would be a gate change for the owner.
