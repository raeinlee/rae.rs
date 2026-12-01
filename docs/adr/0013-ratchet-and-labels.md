# ADR-0013: The ratchet and the label rules

- Status: Proposed in the S0.6a PR. Accepted when the owner merges it.
- Date: 2026-11-30
- Slice: S0.6a (`m0/s0.6a-ratchet`)
- Amended by: ADR-0015 (the score comparison runs on Linux only), ADR-0031 (no successful master
  run: check floors instead of failing)

## Context

G-RATCHET (§6.1, §6.2) fails when a threshold, or a measured coverage or mutation score, falls
below `master`. §6.3's label rules have no gate of their own. Two things are not spelled out:
where `master`'s measured scores come from, and which gate enforces the label scopes.

## Decision

### 1. Thresholds

`gates/scripts/ratchet.ts` compares `gates/thresholds.json` with the copy at the PR's base commit
(outside a PR: where the branch left `master`). It fails when a limit:

- is looser, judged by its direction (a `min` falls, a `max` rises);
- is removed, or changes direction, since either escapes the comparison;
- stops blocking (`blocking: false` where it blocked before).

It also fails when `trace.enforcedMilestones` loses a milestone or `mock.enforceOnRepo` goes from
`true` to `false`. New limits, stricter values and new milestones pass. A base with no thresholds
file, or a file that doesn't parse, fails.

### 2. Measured scores come from master's CI artifacts

Every gauntlet run uploads `reports/` as `gauntlet-reports` (ADR-0002 §5). The ratchet reads the
`metrics` that G-COV and G-MUT wrote (`coverage.*`, `mutation.*`) from the artifact of `master`'s
latest successful push run, through the `gh` CLI and the workflow's token, and compares them with
this run's. It runs after G-COV and G-MUT (order 280).

- A score below `master`'s fails. There is no tolerance: the scores are rounded to two decimals
  by the gates that write them.
- A score that only one side has is listed as **skipped**, not failed: a new mutation area has no
  record on `master`, and an area with no code yet has no score.
- No baseline at all (no successful `master` run, or the download fails) **fails** the gate. A
  ratchet that passes when it can't see `master` would be a silent pass. (Amended by ADR-0031:
  with no successful `master` run, the scores are checked against their floors instead. A failed
  download still fails.)
- Only successful runs count, so a red `master` run never becomes the baseline.

Committing baselines to the repository was the alternative. It needs a bot to write to `master`
after each merge, which the token's read-only permissions and branch protection rule out.

### 3. G-RATCHET enforces the label rules

`gates/scripts/labels.ts` is G-RATCHET's second step. Both guard the same thing: gates and
thresholds changing by the back door. With the PR's labels (from the event file) and every path
it changes since its base (both sides of a rename):

- more than one of `snapshot-update`, `spec-change`, `gate-change` fails;
- `spec-change`: only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`, `docs/plan.md`,
  `docs/adr/` and `SETUP.md`;
- `gate-change`: only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/adr/`,
  `package.json` and `pnpm-lock.yaml` (the lockfile);
- `snapshot-update`: anything except an owner-controlled file, the CLAUDE.md list: `gates/`,
  `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`,
  `docs/requirements.yml`, `ledger/key.json` and `features/`. "Snapshots and the code that causes
  them" has no narrower test that a script can apply; G-GOLD and G-VIS already require the label
  and a reason for each changed snapshot.

A PR with none of the three labels is not restricted here. Outside a PR there are no labels.

## Consequences

- The scores ratchet works from the first PR after merge: `master` already has artifacts.
- A PR that adds untested code to `gates/scripts/` can now fail G-RATCHET even when G-COV passes,
  because repo coverage is compared with `master`, not only with the 90% floor.
- Raising thresholds after a score improves stays a manual `gate-change` (§6.2).
- Artifacts expire after 90 days. If `master` has no successful run in that time, G-RATCHET fails
  until one runs.
