# ADR-0014: A faster gauntlet with the same verdicts

- Status: Proposed in the `gate/gauntlet-speed` PR (owner-directed `gate-change`). Accepted when
  the owner merges it.
- Date: 2026-11-30
- Amends: ADR-0002 §1 (manifest fields), §2 (the runner), §3 (reports); ADR-0006 (how G-UNIT
  and G-COV get their Vitest run).

## Context

A warm local gauntlet took about 2.4 to 3 minutes. Nine gates (G-A11Y, G-BDD, G-HTML, G-JS,
G-LH, G-LINK, G-NOJS, G-REDACT, G-VIS) each ran `pnpm build`. G-UNIT ran the `unit` Vitest
project, then G-COV ran every project again with coverage. Every gate ran one after the other,
G-LH alone took about a minute.

The owner asked for a faster gauntlet in which every gate gives the same verdict on the same
tree, with no threshold, exclude, profile or scope change, and no cache of results from earlier
runs.

## Decision

### 1. Shared steps

A shared step is a file `gates/gauntlet/shared/<id>.json` with `id` (lower case), `title`, `run`
and, optionally, `uses` (§3). A gate lists the steps it needs in `needs`. In each run, a step
runs once, before the first gate that needs it. It runs again in every run: nothing carries over
from an earlier run. With `--only`, the runner runs the steps the named gates need.

If a shared step fails (any of its commands exits non-zero), every gate that needs it fails
without running, and its `reason` names the step and its log. The step's own report is
`reports/shared/<id>.json` and `<id>.log`. `reports/gauntlet.json` lists the steps under
`shared`.

There are two steps:

- `build`: `pnpm build`. The nine gates above need it instead of building for themselves.
- `vitest`: `gates/scripts/vitest-shared.ts` runs every Vitest project once with coverage, the
  run G-COV always made. G-UNIT (`vitest-gate.ts unit --shared`) and G-COV
  (`coverage.ts --shared`) judge that run instead of running Vitest themselves.

### 2. Why G-UNIT's verdict does not change

G-UNIT used to run `--project unit` and judge Vitest's JSON report, the property runs, and the
exit code. Now:

- `gates/vitest/project-reporter.ts` hands Vitest's own `JsonReporter` the `unit` project's test
  files only, so `reports/vitest/shared/unit.json` is built by the same code, from the same
  results, as the report of a run of that project alone.
- The property runs are filtered to the `unit` project's test files.
- Vitest's exit code covers every project, so G-UNIT no longer uses it. It used it for one case:
  Vitest failed although no test did. That happens when Vitest catches an error outside a test.
  The reporter records each such error with the test file it came from. G-UNIT fails on errors
  from its own files and on errors Vitest ties to no file, as a run of its own would have.
- The run is the one G-COV always made, with the same config, the same fixed flags
  (`--update=none`, `--allowOnly=false`) and the same setup file. V8 coverage does not change
  the code that runs. G-COV already measured coverage even when tests failed and left the test
  verdict to G-UNIT, and it still does.
- The gates accept the shared run only if `reports/vitest/shared/run.json` carries the id of the
  current gauntlet run (`$GAUNTLET_RUN`, new each run). A stale or missing run fails the gate.

One difference remains, and it is stricter, not looser: an error Vitest ties to no test file
during the coverage run (for example, the coverage provider crashing) now also fails G-UNIT.
Before, only G-COV failed.

### 3. Gates side by side

Up to `--jobs` gates run at once (default: 4, or fewer CPUs). Three manifest fields keep gates
that share something apart:

- `uses`: names of resources. Gates and shared steps that name the same resource never run at
  the same time.
  - `astro`: the build and G-TYPE (`astro check`) both write `.astro/`.
  - `browser`: G-A11Y, G-BDD, G-NOJS and G-VIS share Playwright's port 4399, `test-results/`
    and the browsers.
  - `vitest`: the shared run, G-KAT and G-GOLD.
- `exclusive: true`: the gate runs alone, before every other gate. G-LH (timing: Lighthouse
  measures the page on this machine) and G-MUT (Stryker's timeouts and its copy of the repo).
  They run exactly as before: with nothing else running.
- `after`: a gate waits for the gates it names when they are part of the run. G-RATCHET waits
  for G-COV and G-MUT, whose reports it reads. `after` may only name earlier gates, so there are
  no cycles, and an exclusive gate cannot have it.

Everything else only reads the source tree, which no gate writes. The gates that read files list
them with git (`gates/scripts/source-files.ts`), and everything gates write (`dist/`, `.astro/`,
`reports/`, `.features-gen/`, `test-results/`, `.stryker-tmp/`, `.lighthouseci/`) is ignored by
git, so it is never in what they read.

### 4. Output and reports in manifest order

Each gate's output is held until every gate before it has finished, then printed, so the output
is the same whatever order gates finish in. A shared step's output is printed just before the
first gate that needs it. Gate reports, `reports/gauntlet.json` and the job summary list gates in
manifest order. The summary adds the wall time and the sum of all gate and step times.

`--jobs 1` runs one gate at a time in manifest order (exclusive gates first).

### 5. No result cache

Nothing is reused from an earlier run: the build and the Vitest run happen in every run, and a
gate refuses a shared Vitest run from another gauntlet run. Stryker's incremental file
(ADR-0007) is unchanged.

## Consequences

- On the owner's machine, a full local gauntlet took 97 s and 133 s in two runs, against 180 s
  before (numbers in the PR). Most of the spread is G-RATCHET downloading `master`'s reports
  (8 s in one run, 51 s in the other). G-LH (about 61 s, alone) is now the floor.
- A gate's `durationMs` no longer includes the build; the step's time is reported on its own.
- A new gate that reads `dist/` adds `"needs": ["build"]` and no build step. A gate that uses a
  browser through Playwright adds `"uses": ["browser"]`. A gate that measures time adds
  `"exclusive": true`.
- ADR-0002 §1 "No other fields are allowed" now allows `needs`, `uses`, `after` and `exclusive`;
  §1 "A step may call a script to produce what it checks, for example `pnpm build`" now goes
  through a shared step.
