# ADR-0116 · Validate by impact: one decision for the jobs, the merge and the scores

Owner-authorized `gate-change`, the one coordinated workflow change ADR-0115 allowed. Amends
ADR-0059 (the quick profile), ADR-0013 and ADR-0031 (score comparisons) and the CI layout of
ADR-0060, ADR-0061, ADR-0089 and ADR-0091 (which jobs start). Closes ADR-0115's exception.

Amended by: ADR-0129 (the cosmetic, behavior and full classes are removed: every PR runs every gate
but G-SELF, and scores are always compared with `master`).

## Context

Every PR ran every gate, and every local quick run ran an exclusive mutation run first: 61.63 s
of a saved 91.01 s quick run. A spacing edit to one style sheet paid for Stryker, a second clean
build, WebKit and Firefox scenarios and every visual view, and none of them could fail on it.

## Decision

1. **Quick leaves out G-MUT, for everyone.** `pnpm gauntlet` keeps it, and
   `node gates/run.mjs --only G-MUT` runs it during strict work. CI still runs it.
2. **One decision.** `gates/scripts/impact.ts` classifies a pull request from its trusted
   base-to-merge diff (HEAD is GitHub's merge commit, its second parent the PR's head, the tree
   clean) and nothing else: no flag, no PR text, no label but G-SELF's, which only adds work.
   - **cosmetic:** only modifications (no rename, deletion, copy, new path or mode change) of a
     style file listed with its proven views in `STYLE_VIEWS`, plus existing G-VIS baselines of
     those views and `docs/plan.md`. Every changed line, added or removed, is printable ASCII
     and is a blank line, a one-line comment or one spacing declaration: margin, padding (up to
     four values), gap (up to two), row and column gap, letter and word spacing (one). Each value
     is `0`, a plain number of `px`, `rem` or `em`, a trusted custom property, or
     `calc(<trusted> * n)` or `calc(<trusted> / n)` with a positive number `n`. A custom property
     is trusted when a test proves every definition of it in `src/` is a non-negative length;
     today that is `--space`. Nothing else qualifies: no line height, keyword, percentage,
     negative or zero factor, other function or custom property, `!important` or selector. A
     diff with no changed line, one git can't show as text (a binary file) or one it can't read
     is not cosmetic. The first entry is `src/styles/posts.css`: the home page, the posts index
     and every post. A test checks that list against current imports and baselines. Fixed
     examples show that changing a gap from `1.2em` to `1.5em` qualifies for the shortcut.
     Percentage and `clamp()` gaps remain valid choices and receive ordinary behavior checks.
   - **behavior:** any other change limited to light-tier code, its baselines and the plan.
   - **full:** everything else and every doubt, including strict code, owner-controlled files,
     tests, dependencies, content, an empty or untrusted diff. Pushes to `master`, the daily
     scheduled run and local runs are always full.
3. **What each class runs.** Every class keeps pre-commit, types, lint, unit and property tests,
   coverage floors, G-A11Y, G-FIT, G-NOJS, G-LH, G-JS, privacy, the boundary and the other
   applicable checks blocking.

   | Class | G-MUT and G-REPRO | Browser work | Measured scores |
   |---|---|---|---|
   | cosmetic | deferred to the push to `master` and the daily run (full G-MUT nightly) | G-BDD in Chromium; G-VIS on the file's views in every engine, theme and width | floors in `master`'s thresholds |
   | behavior | run (G-MUT incremental) | every scenario and engine; G-VIS on every view, since no import graph proves fewer | against `master` |
   | full | run | every route and engine | against `master` |

   G-SELF's jobs start only on `gate-change` PRs, as G-SELF already decided; elsewhere the merge
   reports it deferred to the nightly run.
4. **Execution and evidence together.** A `plan` job in the gauntlet workflow writes the decision
   and the job matrix; only those jobs start. The required `gauntlet` check receives the same
   decision and fails a gate it defers that a job ran anyway, a selected gate no job reported, a
   selected blocking gate or shard that skipped, G-BDD in other engines, G-VIS on other views,
   G-RATCHET on another basis, and a job report that is missing, unreadable, from another runner
   start than its job's summary, or listed by a summary without a run id. Only the decision's
   deferrals show as skipped, with why and when they run, and the gate report names the class.
   That the artifacts belong to this workflow run rests on GitHub: the merge downloads only this
   run's artifacts, every job starts from a clean checkout of the same commit, and the check fails
   unless the plan and every job succeeded. Each job's run id is its own, so rerunning a failed
   job keeps working. The runner records each run's id in every report and tells gates which
   gates the run selected; G-RATCHET counts only this run's reports, fails a score whose gate ran
   but reported none, lists one whose gate the run left out, and, when G-COV is part of the run,
   requires a score for every blocking coverage floor, against floors as against `master`.
5. **Master stays complete.** Pushes to `master` run every gate but G-SELF and compare scores
   with `master`; only successful push runs are the ratchet's baseline, so a cosmetic PR held to
   floors cannot lower the next baseline. A daily scheduled gauntlet run on `master` runs every
   gate but G-SELF, including clean G-REPRO, every scenario in every engine and every visual view;
   its failure shows on `master`'s newest commit. `nightly.yml` keeps the full G-MUT run and
   G-SELF. No job runs a second full mutation run.

## Consequences

- A cosmetic PR's mutation, reproducibility and WebKit or Firefox scenario regressions surface
  after merge, on the push to `master` or the daily run, not before. The owner accepts this later
  detection for spacing-only edits of listed style files; anything else runs as before.
- Local quick runs no longer catch a surviving mutant; CI does. Agents run `--only G-MUT` while
  writing strict logic.
- Fewer automatic shortcuts than §6.7 grants by inspection: a CSS change outside `STYLE_VIEWS`,
  or with any line the narrow grammar doesn't accept, is not cosmetic. Adding a style file to
  `STYLE_VIEWS`, or a custom property to the trusted lengths, is a `gate-change` with its proof.
  A change that defines `--space` as anything but a non-negative length fails that proof's test
  until the property leaves the list.
- The exception of ADR-0115 is used and closed.
