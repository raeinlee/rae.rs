# ADR-0088: Nightly runs G-SELF's browser patches in the pinned CI image

- Status: Proposed in the `gate-change/ci-image-nightly` PR (owner-directed `gate-change`, the
  follow-up ADR-0087 names). Accepted when the owner merges it.
- Date: 2026-12-09
- Related: ADR-0086 (the image), ADR-0087 (the gauntlet's browser jobs in it), ADR-0017 (G-SELF
  nightly), ADR-0059, ADR-0060 and ADR-0061 (the gauntlet's jobs and G-SELF's split).
- Amended by: ADR-0132 (the image jobs share one browser cache; §3)

## Context

After ADR-0087 the gauntlet runs every browser gate, and G-SELF's patches for them, in the CI
image. `nightly.yml` still ran the whole nightly profile, G-MUT and every G-SELF patch, in one job
on the bare runner, where `playwright install --with-deps` downloads the system libraries and fonts
from Ubuntu's mirror. So the nightly proved the browser gates' patches in a different environment
from the one the gauntlet judges PRs in, and paid the mirror's download.

## Decision

### 1. Nightly is split the way the gauntlet splits G-SELF

`nightly.yml` runs five jobs side by side, with the gauntlet's job names and patch selections:

| Job | Runs | Where |
|---|---|---|
| `selftest-bdd` | G-SELF, patches for G-BDD | CI image |
| `selftest-lh` | G-SELF, patches for G-LH | CI image |
| `selftest-a11y` | G-SELF, patches for G-A11Y | CI image |
| `selftest-pages` | G-SELF, patches for G-VIS, G-NOJS, G-FIT | CI image |
| `rest` | the full G-MUT run, and every other G-SELF patch (the catch-all, so a new patch lands there) | bare runner |

Each runs `node gates/run.mjs --profile nightly`, the four image jobs with `--only G-SELF`, so G-SELF
knows it is the nightly run. G-REPRO's network-free build, which the catch-all's G-REPRO patch
runs, stays on the bare runner, as do G-MUT and the incremental state, which only `rest` restores
and saves. A final job, `nightly`, merges the five reports into `nightly-reports` with
`merge-reports.ts`, which now takes the profile to check (`nightly`) as an optional third argument.
It fails a gate that no job or two jobs reported, and fails unless every job succeeded, as the
gauntlet's final job does. The weekly `links` job is unchanged.

### 2. The image is named once

The digest and the container options (`--ipc=host --user 1001`, ADR-0087 §2) live only in
`.github/workflows/ci-image-pin.yml`, a reusable workflow whose one step checks that the reference
is a digest and outputs both. `gauntlet.yml` and `nightly.yml` call it as their `image` job and read
its outputs in `container:`. This is the simplest single source of truth GitHub Actions allows:
YAML anchors don't cross files, and `container.image` can't read a file, only contexts such as
`needs`. A repository variable would sit outside version control, so a commit would no longer name
the image it ran in. A pin change is therefore still one owner-controlled line, reviewed in a
`gate-change` PR. The cost is one short job before the others in each run.

### 3. The tool cache is saved only after the gates ran

The "Save tool downloads" step, in both workflows, now also needs the gates step to have run
(`success` or `failure`). PR #59's first trial failed at `pnpm install` and still saved a ~220-byte
cache under the job's exact key, and later runs restored it, saw a hit, and downloaded the
browsers every time (ADR-0087 follow-ups). The existing cache-hit condition stays.

## The trial

Run 48354919344, started by hand on this branch (`gh workflow run nightly.yml --ref
gate-change/ci-image-nightly -f run=nightly`, commit `fdadfef`), against `master`'s last nightly,
run 48083702418 (2026-12-08, all on the bare runner):

| Job | Where | Before | After | G-SELF |
|---|---|---|---|---|
| `nightly` (everything) | bare runner | 41 min 0 s | | 30 of 30 caught, 2266.7 s |
| `rest` (G-MUT + catch-all) | bare runner | | 5 min 51 s | 23 of 23 caught, 201.2 s |
| `selftest-bdd` | CI image | | 14 min 44 s | 1 of 1 caught, 764.0 s |
| `selftest-lh` | CI image | | 7 min 9 s | 1 of 1 caught, 322.6 s |
| `selftest-a11y` | CI image | | 6 min 21 s | 1 of 1 caught, 269.4 s |
| `selftest-pages` | CI image | | 9 min 43 s | 4 of 4 caught, 461.9 s |
| `nightly` (merge) | bare runner | | 14 s | 30 of 30, one result |

The whole run took 16 min, down from 41 min. Every control run passed, in the image and on the runner.
No gate failed only in the image, and no gate, threshold or baseline changed.

- **G-MUT**, full run on the bare runner: 100.00 (913 killed, 1 timeout, 0 survived, 954 mutants,
  0 reused), as on `master`. 94.9 s, against 143.8 s.
- **Tool cache:** each image job restored the ~220-byte cache PR #59's failed trial left (through
  the restore keys, since the key is new), so the gates downloaded the browsers and the save
  step stored ~533 MB under the new key. `rest` restored its cache and saved 8 MB. The cache-hit
  condition still skips the save when the exact key was restored.
- **No save after an early failure:** a job that fails before its gates, at `pnpm install` say,
  leaves the gates step `skipped`, and the save step now runs only on `success` or `failure`. The
  workflow test `gates/tests/ci-image-pin.test.ts` checks the condition in both workflows. No run
  failed that way during this trial.

## Consequences

- The nightly proves the browser gates' patches in the same image the gauntlet judges PRs in, and
  no nightly job downloads system packages from Ubuntu's mirror.
- The nightly's image jobs share the gauntlet's tool caches of the same job name.
- A new digest goes in `ci-image-pin.yml` only, and changes both workflows at once.
- `pnpm gauntlet:nightly` still runs the whole profile in one local run.
