# ADR-0093: The Workers are named `rae-rs` and `rae-rs-engineering`

- Status: Proposed in the `spec-change/worker-names` PR (owner-directed `spec-change`).
  Accepted when the owner merges it.
- Date: 2026-12-10
- Whitepaper: 0.11.4, §4.1, §4.6.5, §8 (S7.2), §9 (D-5)
- Supersedes: the Worker names in ADR-0071 (decisions 1 to 3). The rest of ADR-0071 stands.

## Context

ADR-0071 named the production Worker `personal` and the engineering Worker
`personal-engineering`, after the repository's name at the time. The repository was renamed
`rae.rs` when it went public, and the Git-connected Worker that `master` deploys to is now named
`rae-rs`. Its address, `https://rae-rs.r-lee-intl.workers.dev`, is production until S7.3 (owner
decision, 2026-12-10). The whitepaper and the plan still named the old Workers.

## Decision

1. **Production Worker `rae-rs`.** ADR-0071's rules for `personal` now apply to `rae-rs`: direct
   upload only after the cutover, preview URLs off, `workers.dev` off once a domain exists.
2. **Engineering Worker `rae-rs-engineering`.** It takes the role ADR-0071 gave
   `personal-engineering`: connected to Git, serving mock-only builds of every branch and of
   `master` after the S7.2 cutover.
3. **Until the cutover, `wrangler.jsonc` names `rae-rs`,** the Git-connected Worker, so
   engineering deploys keep working.

## Consequences

- The whitepaper (0.11.4) and `docs/plan.md` use the new names. Historical records keep the old
  ones: `docs/qa/M0.md`, ADR-0019, ADR-0026, ADR-0062, ADR-0071 and `docs/ops/experiments/`.
- `wrangler.jsonc`, the site address setting and `docs/ops/hosting.md` move to `rae-rs` in S1.10;
  the `production` workflow and the verifier's instructions in the owner's
  `gate-change/m1-qa`.
