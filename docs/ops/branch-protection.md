# Branch protection and labels for `master`

The owner's steps for `master` (whitepaper §6.3, OD-2, OD-11). They take about ten minutes, all
in GitHub's settings. Nothing here can be done from a pull request.

> **Current state (OD-7, OD-11, `docs/plan.md`):** the repository is public, so GitHub can enforce
> rulesets. Steps 2 and 4 were done at M0's close. Steps 1, 3 and 5 are the plan's Owner actions.

When you're done, agents change `master` only through a pull request that passed the `gauntlet`
check and that you approved. History stays linear, nobody can force-push, and changes to
owner-controlled files and real content need your approval (`CODEOWNERS`). You, the only admin and
the only human on the repository, may bypass any of it knowingly (OD-11).

## 1. Give agents their own account

GitHub never counts a pull request's author as its reviewer, and an admin can bypass the ruleset.
So agents must not use your account: they get their own, without admin rights.

1. In a private browser window, sign up for a new GitHub account with an inbox you control that no
   other GitHub account uses (a plus address such as `<you>+rae-agent@gmail.com` works). Turn on
   two-factor authentication, and **Settings → Emails → Keep my email addresses private**.
2. From your account: repository **Settings → Collaborators → Add people**, then accept the
   invitation as the agent. The repository belongs to a personal account, so every collaborator
   gets the Write role; there is no role to choose.
3. As the agent: **Settings → Developer settings → Personal access tokens → Tokens (classic) →
   Generate new token (classic)**, with scopes **`repo`** and **`workflow`** (without `workflow`,
   GitHub refuses any push that changes `.github/workflows/`), and an expiry date. Not a
   fine-grained token: those only reach repositories their resource owner owns, and the agent only
   collaborates on yours. A classic token reaches what the account reaches, which is this
   repository alone, with Write.
4. On every machine where agents run, give the token to agent sessions only, never to `gh` or
   git globally, so your own sessions and other workspaces stay signed in as you:

   ```sh
   # Store the token in Keychain (paste it at both prompts):
   security add-generic-password -a agent-tenx -s agent-tenx-gh -w
   # In this repository, let git push through gh, which reads GH_TOKEN:
   git config --local credential.https://github.com.helper ''
   git config --local --add credential.https://github.com.helper '!gh auth git-credential'
   ```

   Then add to `~/.zshrc` a launcher that refuses to start without the token, so a missing token
   never falls back to your account:

   ```sh
   claude-tenx() {
     local token
     token="$(security find-generic-password -s agent-tenx-gh -w 2>/dev/null)" || {
       echo "claude-tenx: no agent token in Keychain (agent-tenx-gh); not starting." >&2
       return 1
     }
     GH_TOKEN="$token" \
     GIT_AUTHOR_NAME=agent-tenx GIT_AUTHOR_EMAIL=365003901+agent-tenx@users.noreply.github.com \
     GIT_COMMITTER_NAME=agent-tenx GIT_COMMITTER_EMAIL=365003901+agent-tenx@users.noreply.github.com \
     claude "$@"
   }
   ```

   Start agent sessions with `claude-tenx`. In one, `gh api user --jq .login` prints `agent-tenx`.
   This is a default, not a wall: your own login stays on the same macOS user.

One account is enough for any number of agents working at once. When the token expires, store
the new one with `security add-generic-password -U -a agent-tenx -s agent-tenx-gh -w`.

## 2. General settings

**Settings → General → Pull Requests:**

- Allow **rebase merging** only. Turn off **merge commits** (linear history refuses them) and
  **squash merging** (it would fold a slice's failing-test commit into its implementation and hide
  the test-first order). Stacked PRs use rebase and merge.
- Turn on **Automatically delete head branches**. Stacked PRs then retarget to `master` as each
  one merges.

## 3. The ruleset for `master`

**Settings → Rules → Rulesets → New ruleset → New branch ruleset** (not a tag ruleset).

- **Ruleset Name:** `master`.
- **Enforcement status:** **Active**.
- **Bypass list:** **+ Add bypass → Repository admin**, set to **Always allow**. Nobody else.
- **Target branches:** **Add target → Include default branch**.
- **Branch rules:**
  - **Restrict deletions**.
  - **Require linear history**.
  - **Require a pull request before merging**, with **Required approvals: 1**, **Dismiss stale
    pull request approvals when new commits are pushed** and **Require review from Code Owners**.
    An agent can't approve its own PR, so nothing it opens merges without you.
  - **Require status checks to pass**, with **Require branches to be up to date before merging**.
    Under **Add checks**, add **`gauntlet`** from GitHub Actions: the merge job, not the
    `gates (…)` jobs.
  - **Block force pushes**.
  - Leave every other rule off.
- **Create.**

As admin, you merge a PR that isn't approved or green by ticking the bypass box in the merge box,
and your own pushes to `master` go through with a note that rules were bypassed.

## 4. Labels

**Issues → Labels → New label**, three times. The names must match exactly; G-RATCHET reads them
(§6.3, ADR-0013). Colors are up to you.

| Name | Description |
|---|---|
| `gate-change` | Changes the gauntlet or harness: gates/, .github/, CODEOWNERS, CLAUDE.md, .claude/, ADRs, package.json, lockfile |
| `spec-change` | Changes the spec: features/, whitepaper, requirements, plan, ADRs |
| `snapshot-update` | Updates golden or visual snapshots, each with a one-line reason |

Or, from a terminal signed in to GitHub:

```sh
gh label create gate-change --description "Changes the gauntlet or harness (§6.3)"
gh label create spec-change --description "Changes the spec (§6.3)"
gh label create snapshot-update --description "Updates golden or visual snapshots (§6.3)"
```

## 5. Check it worked

- **Settings → Rules → Rulesets** lists `master` as Active, targeting the default branch.
- The next open PR shows **Required** next to `gauntlet` and **Review required**.
- As the agent, `gh pr merge` on its own unapproved PR is refused, and so is
  `git push origin master`.
- On a PR's **Files changed** tab, `CODEOWNERS` shows no error banner. (GitHub flags unknown
  users or bad patterns there.)

Then tell the agent in the next session that the ruleset is in place, and mark both Owner actions
done in `docs/plan.md`.
