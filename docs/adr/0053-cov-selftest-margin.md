# ADR-0053: The G-COV self-test patch must outweigh src/lib/

- Status: Proposed in the `gate-change` PR from `gate/cov-selftest-margin`. Accepted when the owner merges it.
- Date: 2026-12-04
- Amends: the G-COV patch in `gates/selftest/` (ADR-0002 §4).

## Context

G-COV judges `src/lib/` as a whole: lines, branches and functions at 98% or more. The self-test
patch `G-COV--untested-branch.patch` added a function with one untested branch. While `src/lib/`
was small, that one branch pulled it below 98%. By master `198f2e9`, `src/lib/` had 258 statements
and 115 branches. With the patch applied, `src/lib/` still scored 99.55% lines and 99.14% branches,
G-COV passed, and G-SELF reported the patch missed (found on the `gate/mut-fresh-survivors` PR).

## Decision

- The patch's function is tested with one input only, and leaves 19 of 20 branches and 10 of 11
  statements unrun. Measured at `198f2e9`: `src/lib/` 95.72% lines and 85.92% branches, so G-COV fails.
- The margin holds until `src/lib/` has about 8 times today's branches (about 950) and 4 times
  today's statements (about 1,000). The patch header records the size it was measured at.
- G-COV itself, its thresholds and its scope don't change.

## Consequences

- G-SELF proves again that G-COV fails on untested code in `src/lib/`.
- If `src/lib/` grows past that margin, G-SELF reports this patch missed again, the same way. The
  next fix is the same: more untested code in the patch.
- Same PR: `G-VIS--text-color.patch` no longer applied after S1.5b changed the page head
  (`b17b038`), so G-SELF reported it broken in CI. It is re-made against the current
  `Page.astro`, adding the same light-theme text colour after `<title>`.

## Amended 2026-12-30: a larger patch

`src/lib/` reached the margin above: at master `69b6762` it has 937 branches. With the patch applied it
scored 98.01% branches, so G-COV passed and the nightly reported the patch missed (runs 52536344783 and
52712872862). As decided above, the patch gets more untested code, and nothing else changes.

- The function now leaves 99 of 100 branches and 50 of 51 statements unrun. Measured at `69b6762`:
  `src/lib/` 96.71% lines and 90.45% branches, so G-COV fails.
- The branch margin holds until `src/lib/` has about 4,850 branches, about 5 times today's.
