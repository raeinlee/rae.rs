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
  - its evidence: the red commit and the local gauntlet results, including the local red run for
    each self-test patch (CI runs are linked only if they finished on their own);
  - anything the owner must do, and when.

  Each PR also opens with its own "Decisions you're locking in" list, so the review can start
  there.

## Rules for every slice

These are the rules S0.2b worked under. They apply to each slice in a batch.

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
- For each gate: write its self-test patch first and show that it gets through, then build the
  gate until the patch is caught. Write failing tests before the code, and keep the red commit.
- Evidence: put each exit criterion in a table in the PR, with its result and proof. The proof is
  the local gauntlet: for a self-test patch, the local run that turns red with the patch applied
  and the one that turns green without it. Never wait on, poll or watch GitHub CI: push, open the
  PR and start the next slice. CI runs in the background and the owner reads it at review.
- A self-test patch, especially one that edits a locked file, is applied, run and reverted inside
  one turn, as two back-to-back commits (apply, then revert). Never end a turn with a patch
  applied: the Stop hook blocks on any locked file that differs from `master`. Push the apply and
  revert commits together.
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
| 2 | S0.5a, S0.5b, S0.5c, S0.6a, S0.6b | Branch protection and labels need the owner (S0.6b) | Temporary apply and revert commits for self-test patches that target a locked file (S0.6a's G-RATCHET patch edits `gates/thresholds.json`) | planned |
| 3 | S0.7, S0.8, S0.9a | S0.9a needs the owner's Cloudflare dashboard steps, then the first preview link | As for batch 2 | planned |
| 4 | S0.9b, S0.10, S0.11 | M0 closes: the verifier's QA report and the owner's review | As for batch 2. S0.10 may need a session started with `CLAUDE_HARNESS_UNLOCK=1` (plan, S0.10) | planned |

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

## The prompt for each batch

Start a new session on an up-to-date `master` and send the prompt below, with the batch number
and any pre-approvals filled in. Batch 1 has none, so its line reads "Pre-approved: nothing.":

> Run batch N from docs/batches.md: implement its slices in order as stacked PRs, one per slice,
> following "Rules for every slice" there and CLAUDE.md. Pre-approved: <pre-approvals from the
> table, or "nothing">. Stop the batch early only for the reasons under "When the agent stops the
> batch". When every slice is in review, or the batch has stopped, give me the end-of-batch
> summary that docs/batches.md describes, then stop for my review.
