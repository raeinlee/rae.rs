# ADR-0016: Human-owned content, CODEOWNERS and branch protection

- Status: Proposed in the S0.6b PR. Accepted when the owner merges it.
- Date: 2026-11-30
- Slice: S0.6b (`m0/s0.6b-ownership`)

## Context

G-HUMAN (§6.1) fails when "a commit with a Claude co-author trailer (or other agent signature)"
touches `src/content/**` outside `_mock/`, or `ledger/genesis.txt`. The spec doesn't say what
counts as another agent signature, which commits are "the PR's", or how merges count. §6.3 asks
for code-owner review on `master`, but every PR today is opened with the owner's own GitHub
account, and GitHub never counts a PR's author as its reviewer.

## Decision

### 1. Which commits

The PR's commits are those after its base commit: `base..HEAD`, with the base from the PR event
(`pull_request.base.sha`), or outside a PR, where the branch left `master` (as for the label
rules, ADR-0013). On `master` itself there are none, so a push run passes. No base, or a base git
can't find, fails the gate: a check that can't see the commits must not pass.

### 2. What an agent signature is

A commit is agent-signed if any of these holds (case-insensitive):

- a `Co-authored-by:` line names an agent;
- a line says "Generated with" Claude, Copilot, Cursor, Codex, Gemini or Aider (Claude Code's
  "🤖 Generated with [Claude Code]");
- the author or committer names an agent.

"Names an agent" means the name or email contains `claude`, `anthropic`, `copilot`, `cursor`,
`devin`, `codex`, `openai`, `gemini`, `aider` or `[bot]`. Bots count as agents: no bot writes the
owner's words. A person co-author, and GitHub's own merge committer (`noreply@github.com`), don't.

### 3. What a commit touches

Every path it adds, changes or deletes; a rename counts on both sides, so moving a file into or
out of real content is caught. For a merge commit, only the paths whose merged content matches
none of its parents (`git diff-tree --cc`): what was changed while merging. A clean merge that
brings in the owner's content passes.

### 4. CODEOWNERS

One `CODEOWNERS` file at the root, with §6.3's list owned by the owner and `src/content/_mock/`
left without an owner by a later line with no owner. Only anchored paths are used (`/dir/`,
`/file`), so a test can check the file against §6.3 without reimplementing GitHub's glob rules.

### 5. Branch protection

`docs/ops/branch-protection.md` puts the rules in two rulesets. The first (PR required, `gauntlet`
required, linear history, no force pushes, no deletion) has no bypass. The second only requires
code-owner review. While agents open PRs with the owner's account, the owner can bypass the second
to merge, and still can't skip the first. A separate agent account removes the need for the
bypass; the guide recommends it once agents run unattended. The choice is the owner's.

### 6. The PR template

`.github/pull_request_template.md` is Appendix C plus two sections CLAUDE.md and `docs/plan.md`
already require in every PR: "Decisions you're locking in" (at the top) and "Spec conflicts".

## Consequences

- G-HUMAN relies on agents signing their commits. An agent that strips its trailer gets past it;
  CODEOWNERS (the owner's approval on `src/content/**`), the edit hook (§6.7) and the label rules
  are the other layers.
- A false positive needs the commit's signature rewritten; the gate names the commit and the
  reason, so that's quick. A person whose name contains one of the agent words would be flagged.
- Under option A, anything holding the owner's token can bypass code-owner review. The guide
  says so.
