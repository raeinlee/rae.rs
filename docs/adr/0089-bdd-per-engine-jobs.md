# ADR-0089: G-BDD in one CI job per engine

- Status: Proposed in the `gate-change/bdd-per-engine` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-10
- Related: ADR-0059 (the gauntlet's jobs, and the scenarios that run in Chromium only), ADR-0060
  and ADR-0061 (G-SELF split across jobs, and the merge), ADR-0087 (the browser jobs in the CI
  image), PR #63 (the BDD visitor reuses a scenario's page and context).

## Context

The `gates (bdd)` job set the gauntlet's wall time. On run 48374796511 (PR #62) it took 8 min 53 s:
about 48 s of setup, then G-BDD for 462 s. G-BDD runs every scenario in Chromium (1.7 min), then
the scenarios that open a browser in Firefox and WebKit together (6.0 min). All four workers were
busy the whole time, so the job was limited by its total work, about 1,760 test-seconds.

PR #63 cut that work. The test visitor now reuses a scenario's page and context for steps that
read only the page, with the HTTP cache off in every visitor context, in all three engines. (PR
#63's description implies the cache is off in WebKit only; it is off in every engine.) On run
48393425427 the job took 5 min 17 s: G-BDD 261 s, Chromium 1.3 min, then Firefox and WebKit 3.0
min, with 291, 385 and 302 test-seconds. It was still the slowest job, ahead of `gates (pages)`
at 4 min 13 s.

The engines don't depend on one another, and the repository is public, so extra GitHub-hosted
runners cost nothing.

## Decision

### 1. One job per engine

`bdd-chromium`, `bdd-firefox` and `bdd-webkit` replace `bdd` in `gauntlet.yml`. Each runs
`--only G-BDD` in the pinned CI image, with `BDD_ENGINES` naming its engine.

### 2. G-BDD runs the engines `BDD_ENGINES` names

With `BDD_ENGINES=<engine,...>`, `playwright-gate.ts bdd` runs only those engines' projects and
judges only them. Each engine must still run exactly its scenarios, every one passing, and a run
in an engine outside the selection fails as a stray. Every part still checks the feature files,
so a forbidden tag fails all three. Scenarios that open no browser (ADR-0059) still run once, in
the Chromium part. The result records the selection.

Unset or empty, G-BDD runs every engine, so `pnpm gauntlet` and `--only G-BDD` stay one local
run. An engine that isn't one of the three, or is named twice, fails the gate before anything
runs.

### 3. The merge makes one G-BDD

`merge-reports.ts` merges G-BDD the way it merges G-SELF (ADR-0061). G-BDD passes only if every
part passed and each engine ran in exactly one job. It fails when:

- an engine's part is missing, or a part's report is unreadable;
- two jobs ran the same engine;
- a part reported no selection beside the others;
- only some parts skipped;
- any part failed: a short count, a failed scenario or a forbidden tag.

One G-BDD report with no selection, a run of every engine, is kept as it is. The merge keeps its
own copy of the engine list, which a test keeps equal to the gate's. The final `gauntlet` job
runs the merge without installing packages, and `playwright-gate.ts` imports one.

### 4. G-SELF judges G-BDD in every engine

`BDD_ENGINES` joins the variables G-SELF hides from its inner runs. A G-BDD patch is therefore
judged in all three engines, whatever job G-SELF runs in. The `selftest-bdd` job needs no other
change.

### 5. Firefox is not sharded

The brief allowed a Firefox shard if PR #63's numbers showed its job would still be the slowest
by a clear margin. They don't. Firefox's 385 test-seconds are about 100 s on 4 workers, against
about 75 s for Chromium and WebKit, and each job adds the same 48 s of setup. This PR's warm run bears it out: `bdd-firefox` took 3 min 11 s, 23 s more than
`bdd-webkit` and 49 s more than `bdd-chromium`. A shard would add another 48 s of setup to save at
most about a minute of tests.

## Consequences

Measured on GitHub's runners. "Before" is run 48374796511 (PR #62, before PR #63) and run
48393425427 (PR #63). "After" is this PR's labelled run 48401117251, attempt 2, with warm caches.

| | PR #62 | PR #63 | this PR |
|---|---|---|---|
| G-BDD job(s) | `bdd` 8 min 53 s | `bdd` 5 min 17 s | `bdd-chromium` 2:22, `bdd-firefox` 3:11, `bdd-webkit` 2:48 |
| G-BDD (gate time) | 462 s | 261 s | 84 s, 124 s, 111 s; merged 124 s |
| Test-seconds (Chromium, Firefox, WebKit) | 375, 806, 582 | 291, 385, 302 | 300, 448, 402 |

- **More test-seconds, less wall time.** Each engine now has a runner of its own, with four workers
  of the same engine. Each test runs a little slower, but no engine waits for another.
- **First run.** Attempt 1 of the same run was the first under the new job names. Each job restored
  another job's tool cache, so it downloaded Firefox and WebKit inside G-BDD and then saved its own
  cache: 3 min 56 s, 3 min 40 s and 3 min 3 s. Attempt 2 downloaded nothing.
- **An ordinary PR.** The slowest G-BDD job is 3 min 11 s, so the check now waits for `pages`
  (4 min 13 s to 5 min 46 s across these runs) or `lighthouse` (3 to 4 min).
- **A `gate-change` PR.** The check now waits for `selftest-bdd`: 10 min 35 s and 11 min 9 s
  (G-SELF 564 s and 598 s). It runs the whole three-engine G-BDD twice in one job, a control run
  and a patch run, which this ADR leaves alone. Next comes `selftest-pages` at 7 min 15 s to
  9 min 57 s. Attempt 2 took 11 min 47 s from its first job's start to the `gauntlet` check.

- Each engine pays its own setup, about 48 s, so the runners do more work in total. The check
  takes as long as its slowest job, not the sum of them.
- A run where only one engine fails now shows which, in the jobs list and in the merged report.
- Adding an engine means adding it to `ENGINES`, `MERGED_ENGINES` and a job. The workflow test and
  the merge test fail until all three agree.

## Follow-ups

- **`selftest-bdd`**, the slowest job on a `gate-change` PR, can be cut to about one per-engine
  G-BDD job in its own `gate-change`:
  - One selftest job per engine, chosen by G-SELF's own variable `SELFTEST_ENGINES`. G-SELF records
    the engine, sets `BDD_ENGINES` on its inner runs itself, and the merge checks each engine was
    proved exactly once. Each engine then must catch the patch on its own, which is stronger than
    today.
  - Stopping G-SELF's patch run at its first failure (patch run only).
  The same may apply to `selftest-pages`.
- **Installing only the job's own browser** would make a cold cache cheaper. Each `bdd-*` job still
  installs all three engines. With a warm cache this costs nothing, so it is left out.
