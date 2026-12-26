# ADR-0059: The gauntlet in three CI jobs, and a quick local profile

- Status: Proposed in the `gate-change/faster-gauntlet` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-05
- Amends: ADR-0002 §2 (the runner's options), ADR-0014 §3 (where gates run side by side),
  ADR-0008 (which engines run which scenarios).
- Amended by: ADR-0132 (one browser cache, not one per job; §1)

## Context

A normal PR waited about 15.6 minutes for the `gauntlet` check (run 47396845343: 939 s in the
runner). One job ran every gate. G-LH is `exclusive`, so it ran alone for 435 s before anything
else started; then G-BDD, G-A11Y, G-VIS and G-NOJS, which share `uses: browser`, ran one after
another for 488 s. Every other gate fitted beside them. Agents also ran the full gauntlet locally
(about 5 minutes) before every PR, and CI then ran it again.

Every slice waits for this twice. The site is finished sooner if the wait is shorter, as long as
nothing that decides what merges gets weaker. The owner asked for the time to be halved on those
terms.

## Decision

### 1. Three jobs side by side, one required check

`.github/workflows/gauntlet.yml` runs the `pr` profile as a matrix of three jobs, `fail-fast:
false`:

| Job | Runner selection | Gates |
|---|---|---|
| `lighthouse` | `--only G-LH` | G-LH, still alone on its machine |
| `browser` | `--only G-BDD,G-A11Y,G-VIS,G-NOJS` | the browser gates, still one at a time |
| `rest` | `--except G-LH,G-BDD,G-A11Y,G-VIS,G-NOJS` | every other gate, G-SELF included |

A new gate lands in `rest` without a workflow change, because `rest` is "the profile except".

The final job is named `gauntlet`, the one required check. It `needs` the matrix and runs
`if: always()`. It downloads each job's `gauntlet-reports-<job>` artifact and runs
`gates/scripts/merge-reports.ts`. That script writes one `reports/` as a single run would:
`gauntlet.json` lists every `pr` gate in manifest order, `gates/<id>.json` holds each gate's
report, and `jobs/<job>/` keeps each job's full reports. It is uploaded as `gauntlet-reports`, so
the gate report (`gate-comment.ts`) and the ratchet (`ratchet.ts`) read the same artifact
as before and are unchanged.

The merge checks the one thing no single job can: every gate of the profile was reported by
exactly one job. A gate that no job reported, one that two jobs reported, and one outside the
profile each fail, with the reason. The check fails if the merged report fails, or if the matrix
result is anything other than `success`: failed, cancelled or skipped.

The `rest` job alone restores and saves Stryker's incremental state, since only G-MUT uses it.
Each job keys its tool cache by its name, and a new key starts from that job's cache or any
other.

### 2. `--except`

`gates/run.mjs --except <id,...>` runs the profile's gates but the named ones. Unknown ids, and
`--except` together with `--only`, exit with 2. Like `--only`, it replaces only the reports of
the gates it runs. That is the only runner change: groups are selections, not a new manifest
field, so there is nothing else to keep in step. `gates/tests/gauntlet-workflow.test.ts` checks
that the three selections cover every `pr` gate exactly once, and the merge checks it again on
every CI run.

### 3. Scenarios that open no browser run in Chromium only

G-BDD ran all 43 scenarios in Chromium, Firefox and WebKit: 129 tests. Fifteen of them never
load a page. They drive the harness in a temporary repository (the 9 `@harness` pickles), or
build the site and read the build's exit code, output and files (3 in `collections.feature`, 2
production builds that fail in `mock-content.feature`, and `reproducible-build.feature`). In
Firefox and WebKit they ran the same Node code a second and a third time, and the builds are the
slowest scenarios in the suite.

`gates/scripts/playwright-gate.ts` now runs Playwright twice: every scenario in `bdd-chromium`,
then `bdd-firefox` and `bdd-webkit` with `--grep-invert` for those scenarios. Which ones open no
browser is decided in the gate, not in `playwright.config.ts` or `features/`:

- every scenario tagged `@harness`;
- the scenarios named, by feature file, feature and name, in `ONE_ENGINE_SCENARIOS`.

The gate still judges results, not settings. Chromium must run every scenario, and Firefox and
WebKit every scenario except those, each passed, counted per engine. A filter that left out one
scenario too many, or one too few, fails the gate. The filter matches a whole feature and
scenario name followed by the end or a tag, so a scenario whose name only starts the same way
still runs everywhere. A listed scenario that is renamed or removed stops matching and runs in
all three engines again: the list can only fall back to more checking, never to less. A test
checks that every listed scenario exists.

"A production build of the sample site succeeds without the marker" builds, then renders the
built pages with `page.setContent`, so it opens a browser and stays in all three engines. So do
the empty-state and preview-build scenarios, which load pages.

The PR lists the tests before and after: 129 and 99. The 30 that went are those 15 scenarios in
Firefox and WebKit. Every scenario still runs and passes in Chromium.

### 4. A quick local profile

A new profile, `quick`, holds every `pr` gate except G-LH, G-BDD, G-A11Y, G-VIS and G-NOJS: the
same gates as the `rest` job. Each of those manifests lists `"quick"` in `profiles`, the
mechanism ADR-0002 §1 already has for "when a gate runs", so the profile is locked with the gates.
A test checks that `quick` and the `rest` job hold the same gates. `pnpm gauntlet:quick` runs
`node gates/run.mjs --profile quick`.

Agents run `pnpm gauntlet:quick` before opening a PR, instead of the full gauntlet. CI runs
every gate on the PR. CLAUDE.md ("Finishing a turn"), whitepaper §6.7 and `docs/plan.md` ("How
each slice is built") say so. `pnpm gauntlet` still runs everything locally, for whoever wants
it.

### What stays exactly the same

- Every gate runs on every PR and every push to `master`, with the same manifest, command,
  thresholds and verdict. G-LH still has its machine to itself, and the browser gates still
  never overlap.
- `gauntlet` stays the one required check, and it fails if any blocking gate fails (OD-2).
- G-SELF still runs inside that check, on `gate-change` PRs and nightly (OD-8). On other PRs it
  still reports itself skipped in a fraction of a second, so it slows nothing down.
- The gate report still lists every gate, against `master`'s latest successful run.
- `nightly.yml` is unchanged and still runs the nightly profile in one job.

## Consequences

- Wall time is now the slowest job plus the merge (about half a minute), not the sum of G-LH and
  the browser chain. The PR records the times before and after.
- **More billed minutes.** Each of the three jobs checks out, installs and builds the site on its
  own, and the merge job starts a fourth runner: about 3 to 4 extra runner-minutes per run. The
  repository is public, where GitHub's standard runners cost nothing; if it went private, they
  would count against the account's monthly allowance.
- A job that fails no longer delays the others, and each job's log is shorter to read.
- **Failures found in CI rather than locally.** A slice that breaks a browser gate or G-LH learns
  it from the PR's check, not from the local run, and pays for a CI round trip to fix it. Slices
  that touch pages still run the tests relevant to their change, `--only G-BDD` for example,
  as CLAUDE.md already asks.
- **Fewer engines for 15 scenarios.** A step that later starts to load a page in one of them is
  checked in Chromium only until a `gate-change` PR takes it off the list. Steps that open a
  browser ask for the `visitor` or `page` fixture, which is easy to see in review.
- Whitepaper §6.1 says G-BDD runs 100% of scenarios in all three engines, and
  `.claude/rules/testing.md` says every scenario runs in every engine. The owner directed this
  change; the PR lists both texts under "Spec conflicts" for a later spec change.
