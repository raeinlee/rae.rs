# ADR-0061: G-SELF split across five CI jobs

- Status: Proposed in the `gate-change/sharded-selftest` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-05
- Amends: ADR-0060 §1 (the `selftest` job becomes five), ADR-0017 §3 and §4 (the control run
  and the patches are split across jobs on a PR).

## Context

ADR-0060 gave G-SELF its own CI job. On a `gate-change` PR that job now sets the wall time of the
`gauntlet` check: PR #32 waited 29.0 minutes in run 47451684886 and about 25 minutes in run
47455550126, while every other job finished within about 6 minutes.

In run 47455550126 G-SELF took 1442 s, all of it one step after another on one 4-CPU runner:

| Part | Time |
|---|---|
| Control run (every gate once, no patch applied) | 580 s |
| Patches for G-BDD (213 s), G-VIS (151), G-LH (131), G-A11Y (128) and G-NOJS (25) | about 650 s |
| The other 23 patches together | about 130 s |
| Setting up a fresh worktree for each patch | about 80 s |

More Playwright workers on one runner don't help (ADR-0060 §3). More runners do: the browser
gates' patches and their share of the control run can each have a machine of their own.

## Decision

### 1. G-SELF can prove some of its patches

`gates/scripts/selftest.ts` reads two environment variables, which work like `--only` and
`--except` in `gates/run.mjs`:

- `SELFTEST_ONLY=<gates>` proves only the patches that name a listed gate.
- `SELFTEST_EXCEPT=<gates>`, the catch-all, proves every patch that names none of them.

Together, `only` jobs and a catch-all that excepts their gates prove each patch exactly once,
including a patch that names two gates, and a new patch lands in the catch-all.

- The control run still covers exactly the gates the chosen patches name. It always worked this
  out from the patch list; a test now checks that a gate whose patches another job proves is not
  part of this job's control run.
- Only a run without `SELFTEST_ONLY` checks the patch list itself: every gate has a patch, and
  every file in `gates/selftest/` is a well-named patch for known gates. So in CI the catch-all
  checks it once.
- A selection fails G-SELF when both variables are set, when it names a gate with no manifest,
  or when `SELFTEST_ONLY` selects no patch.
- The result records the selection, also when G-SELF skips, so the merge can check the jobs.
- The variables are hidden from the inner runs, as the PR's event file already is.
- Without either variable G-SELF runs every patch, as before. `nightly.yml` and
  `pnpm gauntlet:selftest` set neither, so they don't change.

### 2. Five selftest jobs in CI

They replace the single `selftest` job. Each runs `node gates/run.mjs --only G-SELF` with its
selection, from the matrix:

| Job | Patches |
|---|---|
| `selftest-bdd` | `SELFTEST_ONLY=G-BDD` |
| `selftest-lh` | `SELFTEST_ONLY=G-LH` |
| `selftest-a11y` | `SELFTEST_ONLY=G-A11Y` |
| `selftest-pages` | `SELFTEST_ONLY=G-VIS,G-NOJS` |
| `selftest-rest` | `SELFTEST_EXCEPT=G-BDD,G-LH,G-A11Y,G-VIS,G-NOJS`: every other patch |

G-NOJS's patch is short (25 s), so it shares a job with G-VIS instead of taking a runner of its
own. Only `selftest-rest` restores Stryker's incremental state, which the G-MUT patch needs, and no
selftest job saves it; `rest` still is the only job that saves it.

`gauntlet-workflow.test.ts` checks that the five jobs together prove every patch in
`gates/selftest/` exactly once, that a new patch would land in `selftest-rest`, that
`selftest-rest` is the only job without `SELFTEST_ONLY` and so the only one that checks the patch
list, and which jobs restore and save the state.

### 3. One G-SELF result in the merged report

`merge-reports.ts` makes the selftest jobs' reports one G-SELF result, and writes its report to
`gates/G-SELF.json`, which the gate report reads.

- It passes only if every job reported and every one passed.
- It is skipped only if every job skipped. Skipped in some jobs and not others fails.
- It fails when no job proved a gate's patches (a job's report is missing), when two jobs proved
  the same gate's patches or two catch-alls reported (a duplicate report), when no catch-all
  reported, when a job proved patches the catch-all also proved, and when a job reported G-SELF
  without a selection beside the others. A missing or duplicate report fails it, as it fails any
  other gate.
- Its detail line counts the patches caught in all, with each job's share, and names any job
  that failed, for example "28 of 28 patches caught (selftest-a11y 1 of 1, ...)".
- One G-SELF report without a selection, a run of every patch, is kept as it is.

The merge finds missing jobs from the reports themselves: the catch-all's `SELFTEST_EXCEPT` list
names every gate some other job must cover. It does not need its own copy of the job list.

### What stays the same

- Every patch runs, and every gate it names gets its control check, on the same kind of runner
  (`ubuntu-26.04`), with the same inner command and verdict.
- `gauntlet` is still the one required check (OD-2). G-SELF still runs only on `gate-change` PRs
  and nightly (OD-8); on every other PR each of the five jobs reports it skipped.
- No threshold, patch or gate rule changes. `nightly.yml` is unchanged and still runs every
  patch in one job.

## Consequences

- A `gate-change` PR's wall time becomes the slowest selftest job plus the merge, instead of the
  whole of G-SELF. The slowest should be `selftest-bdd` (G-BDD's control run and patch, plus
  setup). The PR records the times before and after.
- **More runners.** Four more jobs per run. On a `gate-change` PR each one checks out, installs
  and builds on its own, and runs its own control run, so the total runner time grows even as
  the wall time shrinks. On every other PR the five jobs only set up and report G-SELF skipped:
  about a minute each, beside the longer jobs, so a normal PR's wall time stays the same. Free
  while the repository is public (OD-7); if it went private they would count against the
  account's monthly minutes.
- Each job has its own tool cache key (`gauntlet-tools-<os>-<job>-...`); a new key starts from
  any job's cache, so the first run of a new job downloads nothing it can find there.
- Moving a gate's patches out of the catch-all needs both lists changed: a new `SELFTEST_ONLY`
  job and the catch-all's `SELFTEST_EXCEPT`. Forgetting either fails the workflow test, and in CI
  the merge.
- Whitepaper §6.1 (the number of jobs) and `docs/plan.md` OD-8 (where G-SELF runs on a PR)
  describe an earlier layout. The PR lists them under "Spec conflicts" for a later spec change.
