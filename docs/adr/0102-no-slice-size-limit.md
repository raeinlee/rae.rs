# ADR-0102: Slices have no size limit (P7 removed)

- Status: Proposed in the `spec-change/drop-p7` PR. Accepted when the owner merges it.
- Date: 2026-12-14
- Change: spec-change
- Whitepaper: 0.14.0, §2.1

## Context

P7 ("Small slices") said one slice is one PR covering a few R-IDs, with a target of 400 changed
lines or fewer, excluding content, generated files and lockfiles. No gate measured it. The plan
turned it into a rule (a slice past 400 lines is split before its PR opens) and collected
exceptions (Q7 for S1.3a and S1.3b, Q10 for S2.7). S2.1 hit it again: removing G-HUMAN, which
the slice must do (ADR-0074), deletes 448 lines on its own.

The owner reviews behavior, feature files, the gate report and the preview, not code (§2.2), so
a line count says little about the review a PR needs. Splitting to meet it costs extra
`gate-change` PRs, G-SELF runs and unlocked sessions.

## Decision

The owner, 2026-12-14: P7 is removed entirely. Its ID is not reused, like R-CRY-08's. A slice's
size is left to judgment.

What stays, because it lives elsewhere:
- one slice per branch and per PR (`CLAUDE.md`, "How to work");
- labelled PRs limited to their own kind of change (§6.3);
- one commit per logical change (`CLAUDE.md`).

## Consequences

- `docs/plan.md` no longer splits slices by size; Q10's exception is moot.
- No gate, threshold or requirement changes. `requirements.yml` is untouched (§3 is unchanged).
- `CLAUDE.md` never named P7 or the 400 lines, so it needs no change.
