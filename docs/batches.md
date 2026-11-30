# M0 review batches

A guide for grouping adjacent, compatible slices of `docs/plan.md` into **batches**: runs of
consecutive slices that one agent session builds and the owner reviews together. It sets only the
grouping and the review flow. How each slice is built is in `docs/plan.md` ("How each slice is
built"), and the plan wins on anything else.

## How a batch runs

- **Stacked PRs, one per slice.** The first slice branches from an up-to-date `master`; each
  later slice branches from the previous slice's branch, and its PR targets that branch.
- **The owner merges in order.** With "Automatically delete head branches" on, GitHub retargets
  the next PR to `master` after each merge. Once branch protection asks for linear history
  (after S0.6b), use "Rebase and merge"; the next session rebases the remaining branches onto
  `master` before review.
- **The agent stops the batch early** for a dashboard or account step only the owner can do, a
  change to a file already locked on `master` that wasn't pre-approved, a decision the spec
  leaves to the owner, or a spec conflict that blocks the slice. Later slices aren't started.
- **At the end, one summary:** each PR's link and status, the decisions it locks in, its evidence
  and times, and anything the owner must do.

## Batches

| Batch | Slices | Ends because | Pre-approvals | Status |
|---|---|---|---|---|
| 0 | S0.1, S0.2a, S0.2b | (built one at a time, before batches) | n/a | done |
| 1 | S0.3a, S0.3b, S0.4a, S0.4b | The hello-world page exists: the owner can see it locally | none | done |
| 2 | S0.5a, S0.5b, S0.5c, S0.6a, S0.6b | Branch protection and labels need the owner (S0.6b) | none | S0.6b in review (PR #20) |
| 3 | S0.8, S0.7, S0.9a | S0.9a needs the owner's Cloudflare dashboard steps, then the first preview link | none | planned |
| 4 | S0.9b, S0.10, S0.11 | M0 closes: the verifier's QA report and the owner's review | S0.10 may need a session started with `CLAUDE_HARNESS_UNLOCK=1` (plan, S0.10) | planned |

After S0.6b merges, the owner sets up branch protection and the three labels, following
`docs/ops/branch-protection.md`.

## The prompt for each batch

Start a new session on an up-to-date `master` and send:

> Run batch N from docs/batches.md: implement its slices in order as stacked PRs, one per slice,
> following "How each slice is built" in docs/plan.md and CLAUDE.md. Pre-approved: <from the
> table, or "nothing">. Stop early only for the reasons in docs/batches.md. When every slice is
> in review, or the batch has stopped, give me the end-of-batch summary, then stop.
