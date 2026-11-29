# M0 review batches

`docs/plan.md` splits M0 into slices, one branch and one PR each (P7, CLAUDE.md). This file groups
those slices into **batches**: runs of consecutive slices that one agent session builds, and that
the owner reviews and merges together. It changes how slices are scheduled, not what they
contain. When this file and `docs/plan.md` disagree on a slice, the plan wins.

## How a batch works

- **One branch and one PR per slice, stacked.** The batch's first slice branches from an
  up-to-date `master`. Each later slice branches from the previous slice's branch, and its PR
  targets that branch, so the PR's diff shows only its own slice. CI runs on every PR, whatever
  its base.
- **The owner reviews and merges in order.** After a PR merges, its branch is deleted, and GitHub
  then retargets the next PR to `master`. Turn on "Automatically delete head branches" in the
  repository settings (General › Pull Requests) once, so this happens by itself.
- **Merge method.** Until branch protection asks for linear history (after S0.6b), merge with a
  merge commit, as for PRs #2 to #5. The stacked branches then need no changes. From batch 3 on,
  use "Rebase and merge". The next session rebases each remaining branch onto `master` after
  every merge, before that PR is reviewed.
- **The agent works through the slices in order** and stops the batch early when a slice needs
  the owner (below). Slices after a stopped one are not started, because they build on it.
- **At the end, one summary** goes to the owner. It lists each PR with:
  - its link and status;
  - the decisions it locks in (its ADRs and anything else that is hard to change after merge);
  - its evidence: the red commit, the local gauntlet results and the one red `--only` run for
    each self-test patch (CI runs are linked only if they finished on their own);
  - its agent time and full gauntlet time against the targets below, and why, if it ran over;
  - anything the owner must do, and when.

  Each PR also opens with its own "Decisions you're locking in" list, so the review can start
  there.

## Rules for every slice

These are the rules S0.2b worked under, with the faster loop the owner approved on 2026-11-30.
They apply to each slice in a batch.

- Follow CLAUDE.md. Before writing anything, read:
  - whitepaper §2, §6.7 and every §6 subsection the slice's gates touch;
  - the slice's section, "Design rules for M0", Assumptions and Coverage check in
    `docs/plan.md`;
  - ADR-0001 (pinned versions), ADR-0002 (the manifest, report, patch-name and workflow
    contracts), ADR-0004 (`thresholds.json` and `gates/scripts/thresholds.ts`) and ADR-0005
    (the shared file listing in `gates/scripts/source-files.ts`, and suppressions).
- Build only what the slice lists under "Adds". Install the ADR-0001 versions. For any tool
  installed, check its current official documentation (§0.7) and record the exact version in the
  PR.
- Gates and files under `gates/` lock on merge, so make them complete now for every later use the
  plan describes. Settings that define a gate live in `gates/` or are checked against it
  (ADR-0002 §7).
- For each gate: write its self-test patch, then build the gate test first (failing tests
  before the code; keep the red commit), then the gate. Then prove the patch once, in the main
  checkout: apply it, run `node gates/run.mjs --only <gate>`, confirm the gate fails, and revert,
  all in one command that reverts even if the run crashes. For example:

  ```sh
  git apply gates/selftest/<patch> && (trap 'git apply -R gates/selftest/<patch>' EXIT; node gates/run.mjs --only <gate>)
  ```

  That single red result is the evidence. A gate that reads commits rather than files (G-HUMAN)
  gets a local commit inside the same command, undone before the command ends and never pushed.
- Not part of the routine any more: a run showing the patch gets through before the gate exists,
  fresh worktrees with fresh installs, temporary apply and revert commits (on locked files or
  any other), and pushing patches or watching CI for them. Never end a turn with a patch
  applied: the Stop hook blocks on any locked file that differs from `master`.
- **G-SELF (S0.8) is the standing proof.** It applies and runs every patch in `gates/selftest/`
  on every PR that changes `gates/`, and nightly. Once it lands, a slice only adds its patch and
  the one red `--only` result above; G-SELF keeps proving it from then on.
- Inner loop: run only the tests the change touches, plus the Stop hook. Run one full
  `pnpm gauntlet` per slice, at the end, in the main checkout.
- Evidence: put each exit criterion in a table in the PR, with its result and proof: the red
  `--only` run for a self-test patch, the final local gauntlet for the rest. Never wait on, poll
  or watch GitHub CI: push, open the PR and start the next slice. CI runs in the background and
  the owner reads it at review.
- Targets, reported in every PR: agent time on the slice (aim under 1 hour) and full gauntlet
  time (aim under 1 minute once `gate/gauntlet-speed` merges). If a slice runs over either, the
  PR says why.
- Spec silent or ambiguous: choose the simplest option, write an ADR and list it under
  Assumptions. Sources disagree: follow the higher one and list it under Spec conflicts.
- In PR text, put anything that starts with `@` (Gherkin tags, decorators, package scopes) in
  backticks, so GitHub doesn't notify a real user.
- Treat the files of earlier, unmerged slices in the batch as locked. The lock hook only protects
  files already on `master`, so nothing else stops a later slice from editing them.
- Update the `docs/plan.md` Status table: the slice's own row says "in review (PR #n)". The first
  slice of a batch also marks every slice merged since the last update "done".
- A slice is finished when the Stop hook passes and `pnpm gauntlet` is green: push, fill in the
  PR description (whitepaper Appendix C, plus Spec conflicts and "Decisions you're locking in"),
  mark it ready, then start the next slice.

## When the agent stops the batch

It stops before working around any of these, and says what it needs:

- a dashboard or account step only the owner can do;
- a change to a file that is already locked on `master`, unless the owner pre-approved it for
  this batch (below);
- a decision the spec leaves to the owner;
- a spec conflict that blocks the slice. Conflicts that don't block it go under Spec conflicts
  in the PR, and the batch continues.

## Batches

| Batch | Slices | Ends because | Pre-approvals the prompt should give | Status |
|---|---|---|---|---|
| 0 | S0.1, S0.2a, S0.2b | (built one at a time, before batches) | n/a | S0.2b in review (PR #5) |
| 1 | S0.3a, S0.3b, S0.4a, S0.4b | The hello-world page exists: the owner can see it locally | None needed | planned |
| 2 | S0.5a, S0.5b, S0.5c, S0.6a, S0.6b | Branch protection and labels need the owner (S0.6b) | None needed: a self-test patch is applied and reverted in one command in the main checkout, never committed, even when it edits a locked file (S0.6a's G-RATCHET patch edits `gates/thresholds.json`) | planned |
| 3 | S0.8, S0.7, S0.9a | S0.9a needs the owner's Cloudflare dashboard steps, then the first preview link | None needed | planned |
| 4 | S0.9b, S0.10, S0.11 | M0 closes: the verifier's QA report and the owner's review | S0.10 may need a session started with `CLAUDE_HARNESS_UNLOCK=1` (plan, S0.10) | planned |

### Batch 1 notes

- **Before it starts:** PR #5 (S0.2b) is merged, and the session starts from an up-to-date
  `master`.
- **S0.3a:** after it merges, the owner turns on `test:fast` in `.claude/hooks/stop-gate.sh`
  (plan, Owner actions). This doesn't block the batch: later slices run without it until then.
- **S0.4a** adds the first page. To see it locally: `pnpm build`, then `pnpm preview`. It is
  deliberately bare (mock copy, a heading, a main landmark, a footer marker). The real layout
  arrives in M1.
- **S0.4b:** visual baselines are generated in CI's Linux container, not on the owner's machine
  (plan, Assumptions). The slice downloads them from the CI run's artifacts and commits them, and
  the PR says which run produced them.

### Batch 2 notes

- After S0.6b merges, the owner sets up branch protection and the three labels, following
  `docs/ops/branch-protection.md`. Linear history then applies (see "Merge method" above).

### Batch 3 notes

- S0.8 runs first, right after S0.6b, so G-SELF proves every later patch. S0.7 adds no gates, so
  the order between the two changes no patch count.

## The prompt for each batch

Start a new session on an up-to-date `master` and send the prompt below, with the batch number
and any pre-approvals filled in. Batch 1 has none, so its line reads "Pre-approved: nothing.":

> Run batch N from docs/batches.md: implement its slices in order as stacked PRs, one per slice,
> following "Rules for every slice" there and CLAUDE.md. Pre-approved: <pre-approvals from the
> table, or "nothing">. Stop the batch early only for the reasons under "When the agent stops the
> batch". When every slice is in review, or the batch has stopped, give me the end-of-batch
> summary that docs/batches.md describes, then stop for my review.
