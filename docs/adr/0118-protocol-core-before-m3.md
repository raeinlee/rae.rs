# ADR-0118: The protocol core and M2's QA before M3

- Status: Proposed in the `docs/plan-m2-core-first` PR. Accepted when the owner merges it.
- Date: 2026-12-22
- Change: none to the whitepaper (§8 sets no order between M2's protocol core and M3)
- Amends: ADR-0099 §1 (order)

## Context

ADR-0099 put M3 after the editorial boundary (S2.1 to S2.10) and before the protocol core (S2.11
to S2.16). On 2026-12-22 the owner asked to close M2 in one run, in several PRs where needed, with
slices that don't overlap built in parallel.

The protocol core doesn't depend on M3, and M3 doesn't depend on it.

## Decision

1. The order is: the rest of M2a (S2.4b, S2.10), M2b (S2.11 to S2.16), M2's QA run (S2.19), then M3.
   Everything after M3 keeps ADR-0099's order.
2. S2.4b, S2.10, S2.11 and S2.12 are built in parallel, each from `master`. S2.13 to S2.16 are
   stacked, because each uses the one before.

## Consequences

- M2 closes before M3 starts, so its requirements can be enforced earlier.
- The owner sees M3's first review point, the torus on the home page, later.
- ADR-0099's other decisions (the tiers, the reference verifier in M5, the Signer account) stand.
