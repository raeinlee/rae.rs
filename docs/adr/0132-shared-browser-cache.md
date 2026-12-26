# ADR-0132: One shared copy of the browsers in CI's cache

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-26
- Requirements: none changed
- Amends: ADR-0002 §5 (the key of `.cache/tools`), ADR-0059 §1 (a tool cache per job), ADR-0088 §3 and
  its consequences (what the image jobs save, and share by job name)
- Keeps: ADR-0086 (the browsers stay out of the image), ADR-0126 (who writes and reads the mutation
  results)

## Context

GitHub keeps 10 GB of caches per repository by default. Beyond that it deletes the entries used least
recently, and it deletes any entry not used for 7 days
([limits](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#usage-limits-and-eviction-policy)).
No ADR counted against that limit:

- ADR-0002 keyed `.cache/tools` by the lockfile and all of `gates/`, when there was one job.
- ADR-0059 gave each job its own copy. The gauntlet now has 12 jobs that open a browser, and each saved
  the same 533 MB. Every change under `gates/` started a new set, on the PR and again on `master`.
- ADR-0126 relies on the mutation results the nightly saves, and didn't consider losing them.

On 2026-12-25 the caches held 12.4 GB, 22 of 26 entries being copies of the browsers, and the saved
mutation results were gone. Eviction is the likely cause; GitHub keeps no record that proves it.
G-SELF's `selftest-rest` job then took 24 and 20 minutes (runs 51782650075 and 51788511618), against 10 to
13 with the results (runs 51734508728, 51758643812 and 51780835823). Every gate passed, so nothing said why.
On 2026-12-26, after the nightly had saved the results again, the caches held 10.2 GB in 23 entries, 18 of
them browsers.

## Decision

1. **One copy of the browsers.** Every job in the CI image, in `gauntlet.yml` and `nightly.yml`, restores
   `.cache/tools/ms-playwright` under one key: the OS and the exact Playwright version. The version is
   the image's `RS_RAE_CI_PLAYWRIGHT`, read in a step, since expressions can't see a container's
   variables. The job stops if it is missing. `playwright-gate.ts install` already fails if it isn't the
   installed version. There are no restore keys: another version's browsers are of no use.
2. **One job saves it:** the gauntlet's `bdd-chromium`, on a miss, once its gates have **passed**. ADR-0088
   lets a tool cache be saved after failed gates too. Not this one: the key no longer changes with
   `gates/`, and a saved cache can't be overwritten, so an incomplete copy would stay until the next
   Playwright. G-BDD passes only if all three browsers installed. The nightly never saves it.
3. **The jobs on the bare runner keep their own small cache** (gitleaks, about 8 MB), with the key they
   had. Caches saved in the image and on the runner can't restore each other: the paths and the
   compression differ, and GitHub matches on both.
4. **A warning when the mutation results are missing,** on the run and in `selftest-rest`'s summary. It
   never fails the job.
5. **Count before adding.** A new job or cache is counted against the 10 GB in its ADR. Tests hold the
   rest: the browser key uses neither the job nor `gates/`, both workflows use the same key and path, and
   only one step in all the workflows can save the browsers.

## Expected total

| Cache on `master` | Size |
|---|---|
| Browsers | 533 MB |
| pnpm's store, one for the image and one for the bare runner | 606 MB |
| gitleaks, a copy per change to `gates/` or the lockfile, for 7 days | about 8 MB each |
| Mutation results, one per nightly, for 7 days | under 1 MB each |
| **Total** | **about 1.2 GB** |

A PR reads `master`'s caches and `master` can't read a PR's, so a PR that upgrades Playwright saves its
own 533 MB, and `master` saves the copy that stays.

## Consequences

- A change to a gate, the lockfile or the job split no longer makes new copies of the browsers.
- After a Playwright upgrade every image job downloads the browsers until `bdd-chromium` has passed once
  on that PR, and once more on `master`. If G-BDD fails in Chromium, the next run downloads them again.
- The old copies expire by themselves 7 days after their last use. Nothing reads them any more.
- No gate, limit, self-test patch or check changes.

Rejected:

- **Raising the limit:** storage over 10 GB is billed, for copies of the same files.
- **Putting the browsers in the CI image** (ADR-0086): every Playwright upgrade would need a new image
  before its browsers could be fetched.
- **The warning in the gate report:** it would change two gate scripts for one line.
