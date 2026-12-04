# ADR-0057: Fix, lint, typecheck and fast tests run before each commit, not when a turn ends

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Change: `gate-change` (`gate-change/precommit-checks`), directed by the owner.
- Amends: whitepaper §6.7 (hooks), §2.4 (rules), S0.1, the M0 exit criteria, Appendices A and B.

## Context

The Stop hook (`.claude/hooks/stop-gate.sh`) ran `pnpm fix`, `lint`, `typecheck` and `test:fast`
before every agent turn could end, with a tree-fingerprint cache in `.claude/.gate-pass` to skip
trees that had already passed. Most turns don't commit: they read, plan, answer or make one step
of a larger change. Each changed tree still paid for a full type check and the fast tests, often
several times per slice, on work that wasn't ready to be checked. That costs engineering time
(CLAUDE.md, "Engineering time is the most valuable resource") without making anything that
merges safer, because CI decides what merges (§6.7, "Authority").

## Decision

1. **The checks move to a git pre-commit hook.** `lefthook.yml` runs, in order and stopping at
   the first failure: `pnpm fix` (files it rewrote are re-staged, `stage_fixed: true`),
   `pnpm lint`, `pnpm typecheck`, `pnpm test:fast`. It applies to every commit, by an agent or the
   owner.
2. **`lefthook`** (dev dependency, MIT) installs the hook. The `prepare` script runs
   `lefthook install`, so `pnpm install` installs it. lefthook's own postinstall is denied in
   `pnpm-workspace.yaml` (`allowBuilds`), as for esbuild and workerd: `prepare` already does it.
3. **Worktrees.** lefthook writes the hook into the repository's common hooks folder, so agent
   worktrees under `.claude/worktrees/` share it. The hook runs the checks in the worktree being
   committed, with that worktree's `node_modules`.
4. **CI installs.** `lefthook install` writes only under `.git/`, so the CI step that checks
   installing changed no file still passes. Every install here has a `.git`: CI checkouts,
   G-SELF's worktrees and Cloudflare's Git integration. An install without one (a tarball) would
   fail; none exists today, and failing loudly beats skipping the hook silently.
5. **Git's hook environment.** git hands a pre-commit hook variables such as `GIT_INDEX_FILE` that
   point at the repository being committed. Tests that build repositories of their own
   (`gates/tests/selftest.test.ts`) then wrote to the wrong index and failed. The `test:fast` job
   clears them first (`unset $(git rev-parse --local-env-vars)`), the standard way to give a
   child process a clean git environment.
6. **The Stop hook keeps only the locked-file check**, with its `CLAUDE_HARNESS_UNLOCK` bypass.
   It is cheap, and it catches edits made through Bash that the PreToolUse guard cannot see,
   whether or not they are committed. The `.gate-pass` cache and the unused `lib.sh` helpers
   (`pm`, `has_script`, `tree_fingerprint`, `tree_is_clean`) are removed.
7. **No bypass.** Agents MUST NOT bypass git hooks: `--no-verify`, `-n`, `core.hooksPath`,
   `LEFTHOOK=0` or similar (§2.4, CLAUDE.md "Never").
8. **The harness scenarios follow the checks.** The type-error and lint-warning scenarios move from
   `stop-hook.feature` to `pre-commit-hook.feature`, which adds one for a fixable formatting
   problem. The scenario for the `.gate-pass` cache is replaced by one that a turn on a branch with
   no locked change ends.
9. **`lefthook.yml` is owner-controlled.** It holds the checks every commit runs, so an agent
   that could edit it could switch them off. It joins the locked paths everywhere they are listed:
   whitepaper §2.4 and §6.3, CLAUDE.md, `CODEOWNERS`, `LOCKED_RE` in `.claude/hooks/lib.sh` and
   `OWNER_CONTROLLED` in `gates/scripts/labels.ts`. It locks once it is on `master`.
10. **A `gate-change` PR may change what a harness change needs.** The label rule (§6.3) limited
    `gate-change` to `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/adr/`,
    `package.json` and the lockfile. A harness change also needs `lefthook.yml`, the install
    settings (`pnpm-workspace.yaml`, `.gitignore`), the harness scenarios (`features/harness/`) and
    their steps (`tests/bdd/steps/stop-hook.steps.ts`), and the spec text that describes the harness
    (`docs/whitepaper.md`, `docs/plan.md`). Splitting one harness change across `gate-change`,
    `spec-change` and unlabelled PRs that must merge together is worse than one PR the owner
    reviews whole, so `gate-change` now allows these too (owner's decision on PR #26). Other
    feature files and steps, and `docs/requirements.yml`, stay `spec-change` only.
11. **P3's evidence is the failing run, not a red commit.** P3 asked PRs to keep a commit whose
    new tests fail. The pre-commit hook rejects that commit, and bypassing it is forbidden, so the
    PR shows the failing run in its evidence instead: whitepaper P3 and Appendix B,
    `.claude/rules/testing.md` and the standing rules in `docs/plan.md`. The order is unchanged:
    the test is written and seen failing before the code.

## Consequences

- **Trade-off:** a turn can now end with an uncommitted tree that fails lint, types or tests.
  The red code can't be committed, so it can't be pushed or merged.
- **Mitigations:** the no-bypass rule; a task is done only after a commit has passed the hook
  (CLAUDE.md); CI still runs every gate on every PR and decides what merges.
- After this merges, agents can't edit `lefthook.yml`: the PreToolUse guard and the Stop hook
  block it, and CODEOWNERS will require the owner's review once it is enforced (OD-7).
- A `gate-change` PR can now change the whitepaper and the plan. The owner reviews every
  `gate-change` PR in full, so that wider scope is still read by the owner.
