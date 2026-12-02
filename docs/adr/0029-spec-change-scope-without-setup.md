# ADR-0029: A `spec-change` PR no longer covers `SETUP.md`

- Status: Proposed in this `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-02
- Follows: whitepaper v0.8 (§6.3), genesis PR #41.

## Context

`SETUP.md`, the genesis setup guide, was removed when M0 closed. Whitepaper v0.8 dropped it from
the files a `spec-change` PR may change (§6.3). The label rule in `gates/scripts/labels.ts`
still allowed it, so the gate was more permissive than the spec: genesis PR #41 listed this as a spec
conflict.

## Decision

The `spec-change` scope is `features/`, `docs/whitepaper.md`, `docs/requirements.yml`,
`docs/plan.md` and `docs/adr/`, matching §6.3. A `spec-change` PR that adds or changes `SETUP.md`
fails G-RATCHET's label check. `gates/tests/labels.test.ts` moves `SETUP.md` from the allowed
paths to the refused ones.

## Consequences

- The gate and the spec agree again.
- The rule is stricter: nothing that was refused before is allowed now.
- If a setup guide comes back, its home and its label scope are decided in a `spec-change` that
  states it in the whitepaper first.
