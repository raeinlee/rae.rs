# ADR-0091: G-SELF's G-BDD proof in one CI job per engine, and its patch run stops at the first failure

- Status: Proposed in the `gate-change/selftest-bdd-per-engine` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-10
- Related: ADR-0017 (G-SELF), ADR-0060 and ADR-0061 (G-SELF split across jobs, and the merge),
  ADR-0088 (the nightly split the same way), ADR-0089 (G-BDD in one job per engine, and its
  follow-up), ADR-0090 (G-A11Y in a job of its own).

## Context

After ADR-0089 and ADR-0090, `gates (selftest-bdd)` sets the time of a `gate-change` PR's
`gauntlet` check. It proves G-SELF's one G-BDD patch (`G-BDD--empty-home-main.patch`) in one job:
a control run of G-BDD in all three engines, then a patch run in all three engines, one after the
other. G-SELF hides `BDD_ENGINES` from its inner runs (ADR-0089), so the patch is judged in every
engine.

On PR #64's labelled run 48401117251 the job took 10 min 35 s (attempt 1, G-SELF 564 s) and
11 min 9 s (attempt 2, warm caches, G-SELF 598 s), the slowest job in both, ahead of
`selftest-pages` (9 min 57 s, 7 min 15 s). Each per-engine G-BDD job took 2 min 22 s to 3 min
56 s. Locally the same proof took 254 s. At night, the latest run split by ADR-0088 (run
48358730017, a manual run of that branch) spent 16 min 25 s in `nightly (selftest-bdd)`, the
slowest of its jobs.

The patch run is the larger half. It runs every scenario in every engine, although the first
failed scenario already decides that the patch was caught.

## Decision

### 1. One selftest job per engine

`selftest-bdd-chromium`, `selftest-bdd-firefox` and `selftest-bdd-webkit` replace `selftest-bdd`,
in `gauntlet.yml` and in `nightly.yml`. Each runs G-SELF with `SELFTEST_ONLY=G-BDD` and
`SELFTEST_ENGINES` naming its engine, in the CI image.

- **`SELFTEST_ENGINES=<engine,...>`** is G-SELF's own variable, read and validated like
  `SELFTEST_ONLY`: an engine that isn't one of the three, or one named twice, is refused.
- **G-SELF sets `BDD_ENGINES` itself**, to that selection, on its control run and its patch runs.
  `BDD_ENGINES` stays hidden from the inner runs: a value set outside never reaches them. So does
  `SELFTEST_ENGINES`.
- **It is refused, not just failed, beside any selection but exactly `SELFTEST_ONLY=G-BDD`**:
  with no selection, with `SELFTEST_EXCEPT`, or with `SELFTEST_ONLY` naming another gate. Engines
  mean nothing to another gate's patches, and a job proving them once per engine would prove them
  three times. The check reads only the environment, so G-SELF refuses before anything runs, also
  where it would otherwise skip: a misconfigured workflow fails on every PR, not only on the next
  `gate-change` PR or nightly.
- **The result records the engines** in its selection: `{ only: ['G-BDD'], engines: [...] }`.
- **Without `SELFTEST_ENGINES`**, G-SELF judges G-BDD in every engine, as before. `pnpm
  gauntlet:selftest` and every other local run are unchanged.

### 2. The merge checks each engine was proved exactly once

`merge-reports.ts` keeps every check of ADR-0061 and adds these. The merged G-SELF fails when:

- an engine's G-BDD proof is missing, or was made in two jobs;
- a job proved G-BDD's patches in every engine beside jobs that proved them by engine;
- a job with engines selects anything but `SELFTEST_ONLY=G-BDD`, including the catch-all;
- as before: the catch-all also proves G-BDD's patches, or no job proves them; a job failed;
  some jobs skipped and others didn't.

The merged result lists each job's engines. Its count of patches caught sums the jobs' counts,
so G-BDD's patch counts once per engine job: each engine's proof is a proof of its own, and the
jobs list beside the count says which job proved what. The merge still imports only `node:`
modules and `../run.mjs`, and keeps its own copy of the engine list (ADR-0089).

### 3. Every engine must catch the patch on its own

Today a patch is caught when G-BDD fails, and G-BDD fails when any engine fails, so a patch that
broke only Chromium would pass G-SELF even if Firefox and WebKit no longer noticed it. Now each
engine's job must fail G-BDD with the patch applied, or G-SELF fails. This is stronger than
before: it proves each engine's part of G-BDD can fail, not only the whole.

### 4. G-SELF's patch runs stop at their first failure

G-SELF sets `SELFTEST_STOP_AT_FIRST_FAILURE=1` on its patch runs, never on its control run. G-BDD
reads it in `playwright-gate.ts`, so it stays locked with the gates: it passes `--max-failures=1` to
Playwright, and once its Chromium run has failed it starts no run for the other engines. A normal
G-BDD run never sees the variable: G-SELF hides it from its control run, and no workflow sets it
(the workflow tests check both files).

Stopping early cannot turn a failing gate into a passing one. G-BDD passes only if each engine
ran exactly its expected number of scenarios and every one passed. Stopping early only removes
tests from a run: the run that stopped has a failure, and it also ran fewer scenarios than its
engine must, as did any engine that never started. The unit tests show both, and that each way
G-BDD fails without stopping early (a failed, skipped, interrupted or flaky scenario) it still
fails with it.

## Consequences

Measured on GitHub's runners. "Before" is PR #64's labelled run 48401117251. "After" is this PR's
labelled run 48506227163: attempt 1, the first under the new job names, which restored another
job's tool cache, and attempt 2, the rerun with every cache warm. Job times run from the job's
start to its end; the check time runs from the run's first job's start to the end of the
`gauntlet` job.

| | before, attempt 1 | before, attempt 2 | after, attempt 1 | after, attempt 2 (warm) |
|---|---|---|---|---|
| G-SELF's G-BDD proof (job) | `selftest-bdd` 10:35 | `selftest-bdd` 11:09 | chromium 4:13, firefox 4:53, webkit 4:09 | chromium 2:43, firefox 3:53, webkit 3:08 |
| G-SELF in those jobs | 564 s | 598 s | 117, 158, 135 s | 103, 178, 113 s |
| `bdd-*` (for comparison) | 3:56, 3:40, 3:03 | 2:22, 3:11, 2:48 | 3:50, 4:10, 2:46 | 2:55, 3:09, 2:36 |
| `selftest-pages` | 9:57 | 7:15 | 9:45 (G-SELF 469 s) | 6:54 (G-SELF 366 s) |
| Slowest job | `selftest-bdd` | `selftest-bdd` | `selftest-pages` | `selftest-pages` |
| To the `gauntlet` check | 11:01 | 11:47 | 10:12 | 7:17 |

- **The goal is met.** Each `selftest-bdd-*` job now takes about as long as the per-engine G-BDD
  job for its engine: within 45 s of it in the warm run.
- **Why it is that fast.** Each job's control run is one engine's G-BDD, as long as a `bdd-*`
  job's. Its patch run stops at the first failed scenario: locally it ran 1 failed, 9 interrupted
  and 46 to 64 scenarios never started, in 8 s. Locally the whole proof took 66 to 74 s per
  engine, against 254 s for the old one.
- **A `gate-change` PR** now waits for `selftest-pages`: 6:54 warm, 9:45 in attempt 1. Its
  follow-up is below. Every job but G-SELF's ended by 3:26 in the warm run.
- **An ordinary PR** is unchanged: its G-SELF jobs skip, so the check waits for the slowest other
  job, `lighthouse` (3:20) or `bdd-firefox` (3:09) in the warm run, `bdd-firefox` (4:10) in
  attempt 1. As in ADR-0090, this is read off the labelled run; no unlabelled run was made.
- **Nightly.** A manual run of this branch (`workflow_dispatch`, which `nightly.yml` allows on any
  branch), run 48509759900, took 3:50 to 4:15 per `selftest-bdd-*` job (G-SELF 116, 127, 125 s),
  against 16:25 for `selftest-bdd` on ADR-0088's manual run 48358730017, the latest nightly split
  by job. That run came before PR #63 made each G-BDD run faster, so part of the difference is
  PR #63's. The slowest nightly job is now `selftest-pages` (11:28), and the run took 11:50 from
  its first job's start to the end of the `nightly` job, against 16:53. No scheduled nightly has
  run since ADR-0088 merged.
- The runners do two more jobs' setup, about a minute each, in all. The check takes as long as its
  slowest job.
- Adding an engine means adding a `selftest-bdd-<engine>` job in both workflows too. The workflow
  tests fail until every engine is proved in exactly one job, and the merge fails a run where one
  is missing.

## Follow-ups

The other Playwright gates G-SELF proves could stop their patch runs early the same way, each in
its own `gate-change`:

- **G-NOJS** (`playwright-gate.ts nojs`), **G-A11Y** and **G-VIS** (`browser-gate.ts`) and
  **G-FIT** (`fit.ts`) each judge exact sets of test titles through `engineProblems`, as G-BDD
  does, so a run cut short fails for its missing titles. Their specs fail a test when they find a
  problem (axe violations, a spill or overflow, a screenshot diff), so `--max-failures=1` would
  stop them after the first. It applies safely to each.
- **G-VIS** writes missing baselines with `--update-snapshots=missing`. A patch run that stops
  early would write fewer of them, which matters nowhere, since a patch run's baselines are never
  kept, and a missing baseline fails the gate anyway.
- **`selftest-pages`** (9 min 57 s, 7 min 15 s on PR #64's run) proves G-VIS's, G-NOJS's and
  G-FIT's patches one after another, each a full patch run in three engines, so it has the most
  to gain. Its gates could also be split one job per gate, as `selftest-a11y` is.
