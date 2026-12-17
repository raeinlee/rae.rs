# ADR-0111: Set up Node before pnpm in the CI container

- Status: Proposed in the `gate-change/node-before-pnpm` PR (owner-directed `gate-change`).
  Accepted when the owner merges it.
- Date: 2026-12-18
- Change: none to the whitepaper
- Whitepaper: 0.17.0, §6.1, §6.7
- Builds on: ADR-0086 (the pinned CI image, which carries no Node or npm)

## Context

Since about 2026-12-07, gauntlet and nightly jobs that run in the CI container sometimes stop in
the "Set up pnpm" step (`pnpm/action-setup` v6.1.1) with `Error: spawn npm ENOENT`, before any gate
runs. The action installs pnpm by running `npm ci`. The CI image leaves out Node and npm by design
(ADR-0086), so npm has to come from the runner host. GitHub's newer runner hosts don't provide it
to the container.

Evidence, from the job logs ("Runner Image Provisioner" → "Version:") of runs 50054002740,
50059767841, 50064393822 and 50069229799, all attempts, 126 gate jobs:

| Provisioner | Jobs | Crashed in "Set up pnpm" |
|---|---|---|
| 20261111.635 | 110 | 0 |
| 20261207.648 | 14 | 13 |

Master run 50069229799 (e37eb55) is red for this reason only: every gate that ran passed.

## Decision

In `.github/workflows/gauntlet.yml` and `.github/workflows/nightly.yml`:

1. "Set up Node" runs before "Set up pnpm", so the Node and npm that `actions/setup-node` installs
   are on `PATH` when the pnpm action runs `npm ci`. The Node version still comes from
   `devEngines.runtime` in `package.json`.
2. `actions/setup-node` no longer caches the pnpm store (`cache: pnpm`): that option needs pnpm
   already on `PATH`, which it no longer is at that point.
3. `pnpm/action-setup` caches the pnpm store instead (`cache: true`), keyed by the lockfile.

Both actions stay pinned to the same commit SHAs. `production.yml` runs on the bare runner, which
has npm, and is unchanged. `gate-report.yml` has no pnpm step. The nightly `links` job also runs on
the bare runner; it gets the same order so every pnpm setup in the two files reads alike.

## Alternatives

- **`pnpm/action-setup` with `standalone: true`** (installs `@pnpm/exe`, a pnpm that needs no
  Node). Not confirmed to avoid npm: the action may still install the package with npm. Kept as the
  fallback if `actions/setup-node` fails inside the container.
- **Keep npm in the CI image.** Goes against ADR-0086, which removes Node and npm from the image so
  that the Node version comes from one place, `package.json`, through `actions/setup-node`.

## Consequences

- The container no longer depends on the runner host's npm; a job's setup is the same on every
  provisioner.
- The pnpm store cache moves from setup-node's cache entry to pnpm/action-setup's. The first run
  after the merge starts with a cold store, then saves it.
- The PR's own CI is the test: the fix is shown when jobs on provisioner 20261207.648 get past
  setup.
