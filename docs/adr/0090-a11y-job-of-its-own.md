# ADR-0090: G-A11Y in a CI job of its own

- Status: Proposed in the `gate-change/split-pages-job` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-10
- Related: ADR-0059 (the gauntlet's jobs), ADR-0087 (the browser jobs in the CI image), ADR-0089
  (G-BDD in one job per engine).

## Context

After ADR-0089, `gates (pages)` was the slowest job on an ordinary PR. On master run 48406529741
it took 5 min 41 s and the run took 6 min 26 s from push to the `gauntlet` check. The job ran four
browser gates. They share Playwright's port (`uses: browser`), so they take turns within one
runner: G-A11Y 109 s, G-VIS 75 s, G-FIT 28 s and G-NOJS 18 s, 233 s in all, plus about 48 s of
setup and cache saving. The next slowest jobs were `lighthouse` (about 3 to 4.5 min) and
`bdd-firefox` (about 3 min 10 s).

## Decision

`gauntlet.yml` runs the four gates in two jobs, both in the pinned CI image:

- `a11y`: `--only G-A11Y`;
- `pages`: `--only G-VIS,G-NOJS,G-FIT`.

This split gives the smallest longest job. On master's times it is 109 s against 121 s. The only
other split worth weighing, G-A11Y with G-NOJS against G-VIS with G-FIT, gives 127 s against
103 s, and is worse in both of this PR's runs too. Three jobs would add another job's setup to
save at most G-FIT's or G-NOJS's 20 to 30 s, and `pages` would no longer be the slowest job.

Nothing else changes: no gate script, manifest or spec. The selftest jobs stay as they are, and
`nightly.yml` needs no change, because it runs none of these gates, only G-SELF's patches for
them and the nightly profile's G-MUT. The workflow test checks the new jobs: each pr gate but
G-SELF and G-BDD still runs in exactly one job, both new jobs run in the image, and the quick
profile is still exactly the `rest` job. The whitepaper (§6.1) and the plan name no jobs, so
neither changes.

## Consequences

Measured on GitHub's runners. "Before" is master run 48406529741. "After" is this PR's labelled
run 48488447899: attempt 1, the first under the new job name `a11y`, which restored another
job's tool cache, and attempt 2, the re-run with every cache warm.

| | master | attempt 1 | attempt 2 (warm) |
|---|---|---|---|
| Page jobs | `pages` 5:41 | `a11y` 3:12, `pages` 3:16 | `a11y` 3:18, `pages` 3:35 |
| G-A11Y | 109 s | 92 s | 137 s |
| G-VIS, G-FIT, G-NOJS | 75, 28, 18 s | 62, 23, 15 s | 93, 34, 23 s |
| Gates in `pages` (wall) | 233 s, with G-A11Y | 102 s | 152 s |
| `lighthouse` | 4:22 | 4:17 | 3:03 |
| `bdd-firefox` | 3:12 | 3:03 | 3:06 |
| Slowest job but G-SELF's | `pages` 5:41 | `lighthouse` 4:17 | `pages` 3:35 |
| Slowest job | `pages` 5:41 (G-SELF skipped) | `selftest-bdd` 14:19 | `selftest-bdd` 11:26 |
| Run, to the `gauntlet` check | 6:26 | 15:05 | 11:59 |

- **The page gates no longer set the check's time.** The longest page job is now 3 to 3.5 min,
  level with `lighthouse` and `bdd-firefox`. Which of the three is slowest depends on the runner:
  attempt 2's runners ran the page gates about 45% slower than attempt 1's, and its `lighthouse`
  ran faster.
- **An ordinary PR.** Its G-SELF jobs skip, so the check waits for the slowest other job. In
  attempt 2 that job ended 3 min 48 s after the run started, and the `gauntlet` job takes about
  20 s more, so the check would come about 4 min 10 s in, against 6 min 26 s on master. This is
  read off the labelled run, whose other jobs don't depend on G-SELF's; no unlabelled run was
  made.
- **A `gate-change` PR.** Unchanged: the check waits for `selftest-bdd` (11 to 14 min here), then
  `selftest-pages` (8 min 25 s, 9 min 45 s).
- **First run.** Attempt 1 spent about 100 s outside its gates in each new job (attempt 2: about
  60 s), since `a11y` started from another job's tool cache.
- The runners do one more job's setup, about 60 s, in all. The check takes as long as its slowest
  job, not the sum of them.

## Follow-ups

- **`lighthouse`, `bdd-firefox` and `pages` are now level.** Shortening an ordinary PR further
  means shortening all three, or each job's setup, which they all pay.
- **`selftest-bdd`**, the slowest job on a `gate-change` PR, is ADR-0089's follow-up.
