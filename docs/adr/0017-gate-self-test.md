# ADR-0017: How G-SELF proves the gates, and the nightly runs

- Status: Proposed in the S0.8 PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.8 (`m0/s0.8-selftest`)
- Updated: 2026-12-05, measured times and the public repository (OD-7, OD-8, ADR-0059)

## Context

§6.4 says every patch in `gates/selftest/` must make CI fail, and §6.1 runs G-SELF nightly and on
every `gate-change` PR. The plan adds: a fresh worktree per patch, an agent co-author trailer on
the patch's commit, failure when a gate has no patch, G-SELF inside the `gauntlet` check (OD-2),
and a `gauntlet:nightly` script with the full mutation run. The spec doesn't say how a failure is
told apart from a gate that was already failing, what the inner runs see of the PR, how a patch
that changes `package.json` is installed, or how the weekly external-link report runs.

## Decision

1. **When: nightly, and on PRs labelled `gate-change` (OD-8, §6.1).** Only the owner applies
   that label, so the cost (about 15 to 31 minutes in CI; OD-8 in `docs/plan.md` has the runs) falls only on PRs that change the rules. Every
   other run reports G-SELF skipped, with how to run it: local runs, which have no PR, and PRs
   without the label, even ones that change `gates/` (every M0 slice does). Agents never run it
   locally unless the owner asks; `pnpm gauntlet:selftest` (`node gates/run.mjs --profile nightly
   --only G-SELF`) runs it on demand. Each slice still proves its own new patch once, with one
   `--only` run (`docs/plan.md`). The label rules (§6.3, G-RATCHET) limit a `gate-change` PR to
   gate files, so the label can't be put on an ordinary PR to skip anything.
2. **What counts as a patch.** Every file in `gates/selftest/` must be named
   `<gates>--<what>.patch` (ADR-0002 §4). A gate in `gates/gauntlet/` other than G-SELF with no
   patch fails G-SELF, naming the gate. So does a patch naming an unknown gate, or G-SELF itself.
3. **Control run.** Before any patch, every gate the patches name runs once in a clean worktree
   of HEAD. A gate that fails there fails G-SELF: its patches would prove nothing, since it fails
   anyway. This is what makes "the gate failed" mean "the gate caught the patch".
4. **One patch at a time, each in its own worktree** of HEAD in the system's temporary directory.
   The browser gates use fixed ports, so patches never run side by side. Each worktree links the
   main checkout's `.cache/tools/` (pinned, checksummed downloads) and copies `.cache/state/`
   (Stryker's incremental file), then installs from the pnpm store (about 2 s). A patch that
   changes `package.json` installs without `--frozen-lockfile`, and the lockfile pnpm writes is
   committed with it, as the G-DEPS patch asks.
5. **Agent-signed commit.** The patch is committed with `Co-Authored-By: Claude
   <noreply@anthropic.com>`, so the gates that read commits (G-HUMAN, G-SECRETS) see it as an
   agent's PR commit. The commit only exists in the temporary worktree; it is never pushed, and no
   branch points to it.
6. **The inner runs judge the patch alone.** They run `node gates/run.mjs --profile pr --only
   <gates>` without the PR's event file, so labels and the PR description can't excuse a patch,
   and without the job summary file, so they don't write to the PR's page. `GITHUB_ACTIONS` stays,
   so in CI a gate meant for another platform still fails (ADR-0015). Each named gate must report
   `fail`. A `pass` is a missed patch; `skip` or no report is a broken one.
7. **Platforms.** A patch whose gate can't run on this operating system (G-VIS off Linux) is
   skipped locally, visibly, and fails G-SELF in CI.
8. **What it proves.** The worktrees are HEAD. Uncommitted changes are left out, and G-SELF says
   so.
9. **G-SELF is `exclusive`.** It runs first and alone, so its inner runs never compete with
   other gates for ports or the build directory. On the `pr` profile it skips at once.
10. **Nightly workflow.** `.github/workflows/nightly.yml` runs `node gates/run.mjs --profile
    nightly` (the same command as `pnpm gauntlet:nightly`; ADR-0002 §5) every night at 03:17 UTC,
    and the external-link report every Monday at 04:41 UTC. The link job never fails: it writes
    what it finds to the job summary and an artifact. Both can be started by hand.

## Consequences

- Local gauntlets and unlabelled PRs pay nothing for G-SELF. A `gate-change` PR and the nightly
  run pay for the control run plus each patch's gates: 31.4 minutes on PR #28 (run 47414847131)
  and 15.3 minutes on the last green nightly (run 46761437635). On a PR it runs in the `rest`
  job, beside the other jobs (ADR-0059).
- A gate weakened on an unlabelled PR (an agent's M0 slice, say) is caught the following night,
  not before merge. A `gate-change` PR is proven before merge.
- A patch whose gate fails for a reason unrelated to the patch still counts as caught, as long as
  the control run passed. The control run rules out the commonest case: a gate that was already
  failing.
- The repository is public (OD-7), so GitHub's standard runners cost nothing. If it went private
  on the free plan, Actions minutes would be limited, and the nightly run would use some of them
  every night.
