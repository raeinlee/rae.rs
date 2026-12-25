# ADR-0083: G-VIS masks /chain*

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Amended by: ADR-0129 (superseded: G-VIS and its mask are removed)
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.3, §6.1
- Supersedes: nothing; it extends ADR-0066.

## Context

Engineering builds carry a fixture chain whose block 1 is mined and signed at build time, over the mock
state and the commit being built (§4.3). Its hash, signature and fingerprint change with every commit, so
screenshots of `/chain*` would change with every PR, and visual baselines there would mean nothing.

## Decision

G-VIS masks `/chain*`. What those pages show is checked elsewhere:
- G-GOLD checks the fingerprint SVGs for fixed hashes;
- G-CHAIN checks the values with both verifiers;
- G-A11Y, G-FIT and G-HTML check the pages as for any route.

## Consequences

- Adding a mock post changes no baseline outside `/chain*` (M4's exit criteria).
- A layout regression on `/chain/` is caught by G-FIT and G-A11Y, not by a pixel diff.
