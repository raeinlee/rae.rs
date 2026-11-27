# ADR-0003: Requirement milestones and G-TRACE scope

- Status: Accepted (the owner adopted it in whitepaper v0.5, §0.6)
- Date: 2026-11-28
- Slice: M0 planning (`m0/plan`); G-TRACE itself is built in S0.2a
- Numbering: ADR-0001 (stack) and ADR-0002 (gauntlet) stay reserved for S0.1, as whitepaper §8 names them.

## Context

G-TRACE (§6.1) requires that every R-ID in `docs/requirements.yml` has at least one Gherkin
scenario tagged with it, and it blocks merging like every gate that is not marked otherwise.
The 51 requirements in §3 are delivered across M1 to M7 and MX, and their scenarios are written
in the slices that deliver them. Read literally, G-TRACE cannot pass until the last requirement
has a scenario, so CI could not be green at the end of M0 (§8 exit criteria) or of any milestone
before launch.

`docs/requirements.yml` locks as soon as it is on `master` (§2.4), so whatever G-TRACE needs
from it must be in the file now.

G-SELF also needs G-TRACE to catch "Add a requirement ID with no scenario" (§6.4) from M0 on.

## Decision

1. Each entry in `docs/requirements.yml` has a `milestone`: the milestone by whose close at
   least one scenario MUST be tagged with the ID. Values come from §8 (the slice that delivers
   the requirement). Requirements §8 does not place, which are all R-NFR, take M1, the first
   milestone with real pages. R-NFR-06 is M1, not M7 (S7.3), because G-HEADERS enforces the
   headers from S0.9a. No requirement is M0.
2. `gates/thresholds.json` (owner-controlled, created in S0.2a) holds
   `trace.enforcedMilestones`, starting at `["M0"]`. The owner appends a milestone in the
   `gate-change` PR that closes it (for example `"M1"` after the M1 QA report). G-RATCHET treats
   the list as a threshold: it may only grow.
3. G-TRACE fails when:
   - a scenario carries a tag shaped like a requirement ID (`@R-…`) that is not in
     `requirements.yml`;
   - a requirement whose milestone is enforced has no tagged scenario;
   - `requirements.yml` is malformed: a missing field, a duplicate ID, an unknown milestone,
     or `total` not matching the number of entries.
   Tags that are not shaped like requirement IDs (for example `@harness`) are not checked.
4. G-TRACE always reports total coverage (for example `5/51`) for the gate report, whatever
   is enforced.

## Consequences

- CI can be green during M0 while G-TRACE is already active. The §6.4 self-test patch adds a
  requirement with `milestone: M0` and no scenario, and G-TRACE catches it.
- A requirement added later by a `spec-change` PR does not block work until its milestone
  closes, unless it is added to a milestone that is already enforced.
- Closing a milestone needs one owner action: a one-line `gate-change` PR. G-TRACE then proves
  every requirement of that milestone has a scenario.
- G-TRACE proves "at least one scenario", not completeness. A requirement first tagged by an M0
  scenario (for example R-CNT-09 on the hello-world page), or delivered across several
  milestones (for example R-CNT-02's routes), still needs scenarios for each part in the slice
  that delivers it. The verifier (§6.6) checks this at every milestone close, and its
  instructions carry the check (S0.10).
- This narrows a binding gate (§6.1) until launch. The owner adopted it in whitepaper v0.5
  (§0.6), but §0.3 and the §6.1 G-TRACE row still read literally. `docs/plan.md` proposes
  their v0.6 text.
