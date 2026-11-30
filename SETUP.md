# Setup: from this kit to a running M0

This kit is the genesis of the repo: the spec, the agent instructions and the hooks.
Agents build everything else, starting with the gauntlet. Delete this file after M0,
or move it to `docs/`.

## What's in the kit

```
CLAUDE.md                          agent instructions, loaded every session
SETUP.md                           this file
.gitignore
docs/whitepaper.md                 the spec (v0.2)
.claude/settings.json              registers the hooks
.claude/hooks/guard-protected.sh   PreToolUse: blocks edits to locked owner files
.claude/hooks/stop-gate.sh         Stop + SubagentStop: fix, lint, typecheck before finishing
.claude/hooks/lib.sh               shared helpers
```

The hooks need `bash`, `git` and `node` on your machine. They work on macOS's built-in bash 3.2.

## 1. Prerequisites

- Node.js LTS, with pnpm: `corepack enable`
- git, and an empty GitHub repo (no README, no license, no .gitignore)
- Claude Code
- Optional: the GitHub CLI (`gh`) signed in, so agents can open PRs

## 2. Genesis commit

```sh
git clone git@github.com:<you>/<repo>.git
cd <repo>
cp -R ~/Downloads/site-genesis/. .
git add -A
git commit -m "Genesis: whitepaper and agent harness"
git branch -M master   # make sure the production branch is "master"
git push -u origin master
```

From this commit on, everything in the kit is on `master`, so it's locked for agents.
The hooks find the production branch automatically (origin's default branch, then `master`,
then `master`). Set `HARNESS_BASE_BRANCH` to override.

## 3. Start Claude Code and trust the folder

```sh
claude
```

Accept the workspace trust prompt. Claude Code doesn't run hooks from settings files
in an interactive session until you do.

**Smoke test.** Asking Claude to edit a locked file only tests `CLAUDE.md`, because Claude
usually refuses before trying. Test the hook itself from your terminal:

```sh
echo "{\"cwd\":\"$PWD\",\"tool_input\":{\"file_path\":\"$PWD/docs/whitepaper.md\"}}" \
  | bash .claude/hooks/guard-protected.sh; echo "exit=$?"
```

Expect a "Blocked:" message and `exit=2`. The Stop hook stays dormant until slice
S0.1 adds `package.json` with the `fix`, `lint` and `typecheck` scripts.

## 4. Plan M0

Paste this:

> We're starting milestone M0. Read docs/whitepaper.md in full, then re-read §2 and §6.
> Don't write any code yet. On a branch named `m0/plan`:
> 1. Create `docs/requirements.yml` listing every R-ID in §3 with a one-line summary.
> 2. Create `docs/plan.md` breaking M0 into slices S0.1 to S0.10. For each slice, list the
>    gates and R-IDs it covers, the files it adds, the feature files it needs, and its exit criteria.
> 3. End `plan.md` with "Spec conflicts" and "Assumptions" sections.
>
> Commit, push the branch, open a PR if `gh` is available, then stop for my review.

Review the plan, then merge. `docs/requirements.yml` is now locked.

## 5. Build M0, one slice at a time

For each slice, start a new session (or `/clear`) and paste:

> Implement slice S0.<n> from `docs/plan.md` on a branch named `m0/s0.<n>-<short-name>`.
> Follow CLAUDE.md. Write failing tests first wherever the slice has behavior.
> When the Stop hook passes, push the branch, open a PR using the template, then stop.

What you review on each PR:
- feature file changes (behavior);
- the preview deploy, once S0.9a lands;
- the gate report comment, once S0.7 lands;
- any ADRs.

Not the code. If something looks wrong, ask for a failing test that proves it, not a code change.

After S0.3a merges, enable the fast tests in the Stop hook (whitepaper §6.7): in your own editor,
uncomment the `test:fast` line in `.claude/hooks/stop-gate.sh`, and merge that through a PR.

## 6. Turn on branch protection (after S0.6b)

In GitHub, under Settings, then Branches (or Rulesets), protect `master`:
- require a pull request, with review from Code Owners;
- require the `gauntlet` check to pass (it runs every gate and fails if any of them fails);
- block force pushes, and require linear history.

Then create the `snapshot-update`, `spec-change` and `gate-change` labels.
`docs/ops/branch-protection.md`, added in S0.6b, has the exact steps.

Hooks run on your machine and can be bypassed there. This is the layer that can't.

**Current state (OD-7, `docs/plan.md`):** the repository is private on GitHub's free plan, which has
no rulesets or branch protection for private repositories, so the protection above waits until the
repository goes public (the plan's Backlog). Done so far: the three labels exist, and merge commits
and squash merging are off, so PRs land by rebase only. Until then, merge only PRs whose `gauntlet`
check is green.

## 7. Close M0

Run slice S0.11 like the others. It uses the `verifier` subagent from S0.10, which treats the
system as a black box, follows whitepaper §6.6 and writes `docs/qa/M0.md`.

Review the preview together with that report. M0 closes when every row of the two M0 exit
tables in `docs/plan.md` holds.

## Writing content

Content is yours alone (whitepaper §2.3). Agents fill the site with marked mock content
under `src/content/_mock/` so you can see layouts early. You write the real thing in
`src/content/` (posts, work, log) and `src/content/site.yml` (intro, bio, captions, 404
copy, empty-state lines), in your own editor. Production builds fail if any mock content
would ship, or if `site.yml` is missing a string.

## Changing the harness yourself

- Your editor isn't affected by hooks. Edit locked files directly and merge them through a PR.
- To have Claude edit locked files in a session you're directing, start it with
  `CLAUDE_HARNESS_UNLOCK=1 claude`. Agents can't set this themselves.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Edits to locked files aren't blocked | The workspace trust prompt wasn't accepted, or the file isn't on `master` yet |
| "package.json has no "fix" script" | The scaffold slice hasn't added the script contract (whitepaper §6.7) |
| The Stop hook seems to run on every reply | It runs, but skips in milliseconds when the tree hasn't changed since the last pass |
| An agent stops while still red | Claude Code ends the turn after 8 stop-hook blocks in a row with no tool calls in between. The error is still in the transcript; tell it to continue. |
| "locked on master but were changed on this branch" | An agent edited a locked file, possibly through Bash. Revert it with `git checkout master -- <path>` |
