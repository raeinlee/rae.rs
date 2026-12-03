# ADR-0052: G-MUT never reuses an undetected mutation result

- Status: Proposed in the `gate-change` PR from `gate/mut-fresh-survivors`. Accepted when the owner merges it.
- Date: 2026-12-04
- Amends: ADR-0007 §2 ("When": what the `pr` profile reuses).

## Context

G-MUT runs Stryker incrementally on PRs. CI restores `.cache/state/stryker-incremental.json` from
the branch, then from `master` (ADR-0002 §5, ADR-0007 §1). Stryker reuses a mutant's old result
when the mutant and the tests that cover it look unchanged.

On PR #19 (S1.5b) that went wrong for module-level (static) mutants. Three mutants in
`src/lib/markdown/code-classes.ts` (lines 20 and 21, the ANSI arrays; line 82, the `RULE` regex)
stayed "Survived" after the PR added tests that kill them. CI run 47180558210 attempt 1 scored
`other` 99.45, so G-MUT and G-RATCHET failed. A run without the cache scored 100. The same thing
happens locally: seed a fresh incremental file at `0292cfd`, then run at `19d534c` with that file,
and the three stay Survived. The PR only went green after its cached state was deleted by hand.

A reused Killed result can't hide a problem: if the new code still had the bug, the mutant would
be a new key and would run. A reused Survived or NoCoverage result can be stale, though, and it
fails the gate falsely.

## Decision

- On the `pr` profile, if the incremental run leaves any mutant Survived or NoCoverage, G-MUT runs
  Stryker once more with `--force --mutate <files>`, where `<files>` are the files that hold such a
  mutant. The gate judges the report of that second run. Stryker carries the results of the files
  it didn't mutate into that report and into the incremental file (`incremental-differ.js`, "old
  mutants that didn't run this time around"), so it is the merged result. Killed results may
  still be reused. An undetected result never is.
- The gate's value says when this happened: `…; 3 undetected results re-run fresh`. The result
  file has `rerun`, the number of undetected results that were run again (0 when none were).
- The second run's whole files run again, not just the undetected mutants: `--mutate` by file is
  simple and exact. A file with a genuine survivor costs one extra run of that file per PR, and
  then the gate fails anyway.
- If the second run writes no report, or exits non-zero with no other problem, the gate fails,
  as it does for the first run.
- The `nightly` profile already runs every mutant with `--force`, so it never runs a second time.
- No threshold, exclude, area or Stryker setting changes.

## Consequences

- A stale "Survived" no longer needs a manual cache purge. A real survivor still fails: it
  survives the fresh run too. The G-MUT self-test patch (`G-MUT--pow-tests-without-assertions`)
  runs on the `pr` profile, so G-SELF proves exactly this: its survivors are re-run fresh, and the
  gate still fails.
- Checked on the PR #19 case: incremental file seeded by a fresh run at `0292cfd`, then G-MUT
  at `19d534c` as its manifest runs it. The incremental run reused 657 of 707 results and left the
  three `code-classes.ts` mutants (lines 20, 21, 82) Survived. The fresh run of that one file
  (0 of 111 reused) killed them. Merged result: 707 mutants, `other` 100, PASS, value
  `…; 707 mutants, 657 reused; 3 undetected results re-run fresh`.
- PRs with undetected mutants take a little longer (one forced run of the affected files).
- The incremental file saved after such a PR holds the fresh results, so later runs start clean.
