# Branch protection and labels for `master`

The owner's steps after S0.6b merges (whitepaper §6.3, OD-2). They take about ten minutes, all in
the repository's **Settings** on GitHub. Nothing here can be done from a pull request.

> **Current state (OD-7, `docs/plan.md`):** the repository is private on GitHub's free plan, which
> has no rulesets or branch protection for private repositories. Do steps 2 and 4 now; steps 1, 3
> and 5 wait until the repository goes public (see the plan's Backlog).

When you're done, `master` only changes through a pull request that passed the `gauntlet` check,
history stays linear, nobody can force-push, and changes to owner-controlled files and real
content need your approval (`CODEOWNERS`).

## 1. Decide who opens pull requests

GitHub never counts a pull request's author as its reviewer. Today agents open pull requests with
your GitHub account, so you are the author of every PR and can't approve one. Pick one:

- **A. Keep using your account (no setup).** You merge by bypassing the code-owner rule, which is
  a click in the merge box. Step 3 puts that rule in its own ruleset, so the bypass never skips
  the `gauntlet` check, linear history or the force-push block. The cost: anything holding your
  token, including an agent, can also bypass code-owner review. CODEOWNERS then documents who
  owns what, and your review is a habit, not a lock.
- **B. Give agents their own account (stronger).** Create a second GitHub account (or a
  fine-grained token for one) with **Write** access, not Admin, and sign the agent's `gh` in with
  it. You review and approve its PRs like anyone else's, and nothing an agent holds can bypass
  code-owner review. Leave the bypass list in step 3 empty.

Recommended: **B** once agents run unattended; **A** is fine while you start every session.

## 2. General settings

**Settings → General → Pull Requests:**

- Allow **rebase merging** only. Turn off **merge commits** (linear history refuses them) and
  **squash merging** (it would fold a slice's failing-test commit into its implementation and hide
  the test-first order). Batches use rebase and merge (`docs/batches.md`).
- Turn on **Automatically delete head branches**. Stacked PRs then retarget to `master` as each
  one merges.

## 3. Rulesets for `master`

**Settings → Rules → Rulesets → New ruleset → New branch ruleset.** Create two rulesets. Both:
**Enforcement status: Active**; **Target branches → Add target → Include default branch**.

### Ruleset 1: `master: gauntlet` (no bypass)

Leave the bypass list empty. Turn on:

- **Restrict deletions**.
- **Require linear history**.
- **Require a pull request before merging**, with **Required approvals: 0**.
- **Require status checks to pass**: add the check **`gauntlet`** (source: GitHub Actions). Also
  turn on **Require branches to be up to date before merging**, so the check ran against the
  current `master`.
- **Block force pushes**.

### Ruleset 2: `master: code owners`

Turn on:

- **Require a pull request before merging**, with **Required approvals: 1** and **Require review
  from Code Owners**. Also turn on **Dismiss stale pull request approvals when new commits are
  pushed**.

Bypass list:

- Option A (step 1): add **Repository admin**, and set it to **For pull requests only**.
- Option B: leave it empty.

GitHub applies both rulesets together; a bypass only lifts the rules of its own ruleset. So under
option A, the merge box lets you bypass the review requirement, while ruleset 1 still requires a
green `gauntlet` and linear history.

## 4. Labels

**Issues → Labels → New label**, three times. The names must match exactly; G-RATCHET reads them
(§6.3, ADR-0013). Colors are up to you.

| Name | Description |
|---|---|
| `gate-change` | Changes the gauntlet or harness: gates/, .github/, CODEOWNERS, CLAUDE.md, .claude/, ADRs, package.json, lockfile |
| `spec-change` | Changes the spec: features/, whitepaper, requirements, plan, ADRs, SETUP.md |
| `snapshot-update` | Updates golden or visual snapshots, each with a one-line reason |

Or, from a terminal signed in to GitHub:

```sh
gh label create gate-change --description "Changes the gauntlet or harness (§6.3)"
gh label create spec-change --description "Changes the spec (§6.3)"
gh label create snapshot-update --description "Updates golden or visual snapshots (§6.3)"
```

## 5. Check it worked

- **Settings → Rules → Rulesets** lists both rulesets as Active, targeting `master`.
- The next open PR shows **Required** next to `gauntlet`, and **Review required: code owners**
  when it changes an owner-controlled file.
- On a PR's **Files changed** tab, `CODEOWNERS` shows no error banner. (GitHub flags unknown
  users or bad patterns there.)
- `git push --force origin master` from a clone is refused.

Then tell the agent in the next session that branch protection and the labels are in place. The
M0 exit check "Branch protection and the three labels are set up" (`docs/plan.md`) is yours to
confirm.
