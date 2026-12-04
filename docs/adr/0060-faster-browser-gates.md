# ADR-0060: Five CI jobs, and the browser gates on every CPU

- Status: Proposed in the `gate-change/faster-browser-gates` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-05
- Amends: ADR-0059 §1 (the jobs) and §4 (the `quick` profile), ADR-0017 §1 (where G-SELF runs on
  a PR).

## Context

ADR-0059 split CI into three jobs and found that the gauntlet was slow because of scheduling, not
because it checked too much. Gates queued on one 4-core runner and slowed each other down: G-LH
took 435 s in the shared job, and about 3 minutes as a job of its own. The check takes as long as
its slowest job, not the sum of the jobs. The repository is public, so extra GitHub-hosted runners
cost nothing.

After ADR-0059 two jobs set the wall time:

- On a normal PR, the `browser` job: G-BDD, G-A11Y, G-VIS and G-NOJS share `uses: browser`, so
  they ran one after another. On run 47437740133 that took 9.1 minutes (511 s of gates), while
  `lighthouse` took 3.0 and `rest` 1.5.
- On a `gate-change` PR, the `rest` job: G-SELF is `exclusive`, so it ran first and alone, and
  every other gate in `rest` waited for it. On PR #28's last run (47423834340) `rest` took 26.7
  minutes, G-SELF 1506 s of them.

Speedups come in two kinds. Layout speedups (more jobs) shorten the PR check only. Gate speedups
(a gate does its work faster) shorten the PR check, local runs and G-SELF, which runs its patches'
gates one after another on one machine. A shorter check means each slice merges sooner, so the
site is finished sooner. The owner asked for both kinds, with no check made weaker.

## Decision

### 1. Five jobs (layout)

| Job | Runner selection | Gates |
|---|---|---|
| `lighthouse` | `--only G-LH` | G-LH, alone on its machine |
| `bdd` | `--only G-BDD` | G-BDD |
| `pages` | `--only G-A11Y,G-VIS,G-NOJS` | the other browser gates, still one at a time |
| `selftest` | `--only G-SELF` | G-SELF, on `gate-change` PRs; skipped in a fraction of a second otherwise |
| `rest` | `--except G-LH,G-BDD,G-A11Y,G-VIS,G-NOJS,G-SELF` | every other gate; a new gate lands here |

`uses: browser` exists because Playwright's port and `test-results/` are fixed. Each runner has
its own, so gates on different runners need not take turns. Within a job the runner still keeps
them apart.

G-SELF copies Stryker's incremental state into each patch's worktree (ADR-0017 §4), so the
`selftest` job restores `.cache/state` as `rest` does. Only `rest` saves it, so the two jobs never
write the same cache.

Nothing else changes: the merge (`merge-reports.ts`) still fails a gate that no job or two jobs
reported, the final `gauntlet` job is still the one required check, and the gate report and the
ratchet read the same merged artifact. `gauntlet-workflow.test.ts` checks the five selections,
that they cover every `pr` gate exactly once, and which jobs restore and save the state.

### 2. `quick` is again exactly the `rest` job

G-SELF leaves the `quick` profile, where it only ever reported itself skipped. `quick` is again
the `rest` job's gates, which a test checks. `pnpm gauntlet` and `pnpm gauntlet:selftest` are
unchanged.

### 3. One Playwright worker per CPU, fully parallel (gate speed)

`playwright-gate.ts` (G-BDD, G-NOJS) and `browser-gate.ts` (G-A11Y, G-VIS) pass
`--workers=<CPUs at run time>` and `--fully-parallel` to every Playwright run. They are set in
the gate scripts, so they are locked with the gates; `playwright.config.ts` is outside what a
`gate-change` PR may change. Playwright's default is half the CPUs, with tests in one file run
in order on one worker. The browser specs are few files with many tests (G-A11Y is one file of
68 tests per engine), so more workers alone changed nothing locally. Fully parallel lets them
use the workers.

Measured on the owner's Mac (10 CPUs; one run each; G-VIS runs on Linux only):

| Setting | G-BDD | G-A11Y | G-NOJS |
|---|---|---|---|
| default (5 workers, files in parallel) | 89.5 s | 53.9 s | 8.7 s |
| 4 workers | 86.7 | 54.3 | 8.8 |
| 10 workers | 87.5 | 53.6 | 8.7 |
| 4 workers, fully parallel | 80.4 | 45.7 | 9.6 |
| 10 workers, fully parallel | 74.5 | 39.7 | 12.9 |

And on GitHub's 4-CPU runner (`bench/playwright-workers`, a throwaway branch; runs 47443320911,
47445062927 and 47446988400), the four browser gates one after another:

| Setting | Runs (s) |
|---|---|
| default (2 workers) | 399, 521, 426 |
| 3 workers | 492, 354 |
| 4 workers | 392, 380 |
| 2 workers, fully parallel | 460, 365, 475 |
| 4 workers, fully parallel (chosen) | 450, 399, 372, 383, 482, 497, 403, 487 |
| 8 workers, fully parallel | failed: 30 s test timeouts in Firefox and WebKit, G-VIS diffs |

The CI runs split into two groups, about 355 to 405 s and 450 to 520 s, whatever the setting, so
the runner's own speed varies more than the setting changes it. On CI the setting is no faster
within that spread; on the Mac it takes 15 s off G-BDD and 14 s off G-A11Y. Twice the CPUs
overloads the runner, so the count is the CPUs, never more. One rule fits both machines: the
CPU count at run time (`os.availableParallelism()`).

### What stays exactly the same

- Every gate runs on every PR and every push to `master`, with the same manifest, command,
  thresholds and verdict. Each gate still judges every engine's results and the full list of
  tests it expects. `--fully-parallel` and `--workers` change when tests run, never which:
  `playwright test --list` gives the same tests for every project with and without them (43 per
  bdd project, 153 per e2e project, empty diff).
- G-LH still has its machine to itself, and the browser gates in one job never overlap.
- `gauntlet` is still the one required check, and fails if any job fails or any gate is missing
  (OD-2). G-SELF still runs inside it, on `gate-change` PRs and nightly (OD-8).
- `nightly.yml` still runs the nightly profile in one job; it gains only the faster browser
  gates.

## Consequences

- A normal PR's wall time is now the slower of G-BDD and the page gates, each on its own runner,
  plus the merge. A `gate-change` PR's is G-SELF's job plus the merge. The PR records the times
  before and after.
- **More runners.** Five jobs and the merge: two more runners per run than ADR-0059, each
  checking out, installing and building on its own (about 1.5 minutes each). Free while the
  repository is public; if it went private they would count against the account's monthly
  minutes.
- **Flaky tests under parallel runs.** More tests at once can expose tests that depend on order
  or shared state, or that time out on a busy machine. Ruled out as far as measuring can: each
  scenario that builds or drives the harness works in its own temporary copy and keeps its state
  in its worker; every browser gate passed 5 runs of 5 in CI (run 47446988400, G-VIS included)
  and 5 of 5 locally with the chosen setting; and the one overloaded setting (8 workers on 4
  CPUs) is the one not chosen. Retries stay at 0, so a flaky test fails its gate, and any one
  that shows up later is fixed, not retried.
- G-NOJS is a few seconds slower locally with every CPU busy (8.7 → 13 s). It runs beside the
  slower gates, so the total is shorter.
- Whitepaper §6.1 ("three jobs"), §6.7 ("every gate but G-LH and the browser gates") and
  `docs/plan.md` OD-8 ("G-SELF runs in the `rest` job") describe ADR-0059's layout. The PR lists
  them under "Spec conflicts" for a later spec change.
