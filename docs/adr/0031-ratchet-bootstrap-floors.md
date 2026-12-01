# ADR-0031: The ratchet checks floors when master has never gone green

- Status: Proposed in the `gate/ratchet-bootstrap` PR (owner-directed `gate-change`). Accepted
  when the owner merges it.
- Date: 2026-12-02
- Amends: ADR-0013 §2 (the "no baseline at all fails" clause).

## Context

The project moved to a new public repository. In a repository with no successful `master` run of
`gauntlet.yml`, ADR-0013 §2 makes G-RATCHET's `scores` step fail with
`no baseline: master has no successful gauntlet run.` `master` can't go green until G-RATCHET
passes, and G-RATCHET can't pass until `master` has gone green. This deadlock never resolves by
itself. Every new repository, fork or migration hits it. All three `master` runs in the new
repository failed this way.

ADR-0013 §2 puts two cases under "no baseline". They are not alike:

- **The download fails** (no `gh`, a bad token, an expired artifact). `master` has a record, but
  this run can't see it. Passing here would be a silent pass, as ADR-0013 says.
- **`master` has never had a successful run.** There is no record to see, and nothing produces
  one until this gate passes.

## Decision

Only the second case changes. When `gh run list` finds no successful `master` push run, the
`scores` step checks each coverage and mutation score from this run against its floor in
`gates/thresholds.json`, as `master` has it (the PR's base). A branch can't loosen the floor it is
checked against.

- A floor is a blocking `min` limit with the score's ID. A score below its floor fails.
- A score with no floor is listed as **skipped**, the same way one-sided scores already are.
- The output and the gate report say so: `no baseline: master has no successful gauntlet run;
  checked N scores against the gates/thresholds.json floors on master`. `$GATE_RESULT` records
  `baseline: null` and `fallback: "thresholds"`. Comparisons against `master` record
  `fallback: null`.
- If `master`'s thresholds can't be read, the step fails.

Unchanged: a failed listing or download still fails the gate, and a red run still never becomes
the baseline. Once `master` has a successful run, the normal comparison takes over by itself.

## Consequences

- A new repository, fork or migration can bootstrap: the first `master` run that passes every
  other gate goes green and becomes the baseline.
- **The floors are weak during that window.** The coverage and mutation floors are G-COV's and
  G-MUT's own pass limits, so the fallback catches nothing those two gates don't already catch on
  the same run. The only extra protection is that it uses `master`'s floors, which a branch can't
  change. The fallback is a bootstrap, not a ratchet. Until `master`'s first green run, a score
  can fall as far as its floor (for example repository line coverage from about 98% to 90%) and
  pass. The owner keeps the window short by getting `master` green before merging feature work.
  The floors themselves stay as they are: raising them is a separate `gate-change` (§6.2).
- Deleting every successful `master` run would reopen the window. Only someone with admin
  rights on the repository can do that.
- G-SELF gets no patch for the fallback. The fallback only runs while `master` has never gone
  green, so a patch that exercises it would stop being caught after the first green run. Unit
  tests in `gates/tests/ratchet.test.ts` cover it instead. G-RATCHET's existing patch (lowering
  a coverage threshold) is still caught by the `thresholds` step.
