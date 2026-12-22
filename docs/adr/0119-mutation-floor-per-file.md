# ADR-0119: G-MUT's floor applies to each file

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-23
- Change: whitepaper 0.19.1, §6.1 (the G-MUT row)
- Whitepaper: 0.19.0, §6.1 (G-MUT, G-RATCHET), §6.4
- Builds on: ADR-0007 (G-MUT), ADR-0052 (undetected results run fresh)

## Context

G-MUT judged each area of `src/lib/` as a whole. While `chain` held little besides `pow.ts`, deleting
the assertions from the proof-of-work tests pulled the area below 90. S2.11 to S2.14 added five
well-tested files. The nightly run of 2026-12-22 then missed that self-test patch: the area stayed at 90
or above, although `pow.ts` alone scores 76.47 with the patch applied.

## Decision

Each file must meet its area's limit, as well as the area. The limits in `gates/thresholds.json` don't
change, and a file with no valid mutant passes. The metrics G-RATCHET compares stay per area.

## Consequences

- A larger area can no longer hide a weakly tested file, and the self-test patch is caught again.
- In a file with few mutants, one survivor can fail the gate. Kill it with a test or, when it is
  equivalent, use the documented route in `gates/equivalent-mutants.md`.
- Rejected: only widening the self-test patch. It would go stale again as the area grows.
