# ADR-0071: Two Workers: production by direct upload, engineering previews from Git

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §4.1, §4.6, §9 (D-5)
- Supersedes, from launch: ADR-0019 §6 ("`SITE_ENV=preview` on every build, production
  included, until launch") and the Git-integrated production deploy it describes. ADR-0026's
  post-deploy check is kept, with a new trigger.

## Context

Today a merge to `master` deploys the production Worker `personal` through Cloudflare's Git
integration. In the new design, real content never enters the engineering repository, and
publication is the owner's local workflow, gated, signed and recorded in the ledger before
anything goes live. A merge can't be allowed to change production.

## Decision

1. **Production Worker `personal`:** direct upload only, from the owner's publication workflow,
   with a token scoped to Workers kept in the store's `secrets/`. `preview_urls` is off; the
   `workers.dev` address is turned off once a domain exists. Hosting rollbacks are forbidden: a
   rollback is a new block.
2. **Engineering Worker `personal-engineering`:** connected to Git. It serves mock-only builds of
   every branch and of `master`, labelled as a TEST chain and sent with `X-Robots-Tag: noindex`.
3. **The cutover happens at launch (M7),** after a trial on disposable Workers shows that:
   - a direct upload works with the scoped token;
   - old versions are unreachable with previews off;
   - `_headers` and the not-found page behave as they do today.

   Until then, the current Git-integrated `personal` stays as it is. Production `personal` is
   never touched before the cutover.
4. **The production check** (ADR-0026) runs after each deploy, daily and on demand, and reads the
   routes from the live sitemap, not from a local build.

## Consequences

- G-HEADERS checks the headers of both configurations.
- `docs/ops/hosting.md` is rewritten at the cutover.
- Cloudflare's internal retention of old versions is outside the site's control (§4.7).
