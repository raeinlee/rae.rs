# ADR-0027: The Stop hook treats a renamed or moved locked file as changed

- Status: Proposed in the S0.13 PR. Accepted when the owner merges it, together with the owner's
  `gate-change` PR that changes `.claude/hooks/lib.sh`.
- Date: 2026-12-01
- Slice: S0.13 (`m0/s0.13-hook-locked-renames`)
- Fixes: M0 QA failure F2 (`docs/qa/M0.md`).

## Context

Whitepaper §2.4 forbids changing a locked file "by any route", renames included. The Stop hook
(§6.7) checks this before every turn ends: `changed_locked_paths` in `.claude/hooks/lib.sh` lists
the paths `git diff --name-only <base>` reports and keeps those that are owner-controlled and
exist on `master`.

Git detects renames by default, so for a rename that diff reports only the new path. The new path
doesn't exist on `master`, so the hook finds nothing locked and lets the turn end. A deletion
reports the old path, which is why deletions were caught. The M0 verifier found the gap:
`git mv CLAUDE.md docs/CLAUDE-moved.md`, staged or committed, and renaming or moving
`features/site/baseline.feature`, all ended the turn with exit 0.

CI's label rules (`gates/scripts/labels.ts`) already check both sides of a rename. CI doesn't
check the lock on unlabeled PRs; CODEOWNERS and the owner's review do (OD-7). So only the hook
needs the fix.

## Decision

1. `changed_locked_paths` runs `git diff --name-only --no-renames <base>`. A rename then shows as
   the old path deleted and the new path added, and the old path is locked. This is the whole
   change: one flag on one line of `.claude/hooks/lib.sh`.
2. `.claude/hooks/` is locked and agents may not change hooks (CLAUDE.md, §2.4), so the owner
   makes that change in a `gate-change` PR. The S0.13 PR carries the scenarios, their steps and
   this ADR.
3. `features/harness/locked-renames.feature` (`@harness`) is the test, one scenario per case the
   verifier found: `CLAUDE.md` renamed committed, and staged but not committed; a feature file
   renamed inside `features/`; and moved out of it.

## Consequences

- Renaming or moving a locked file now stops the turn and names the old path, as an edit or a
  deletion does.
- The S0.13 PR's G-BDD fails until the owner's `gate-change` PR merges, because the scenarios
  test the hook on the branch. Merge order: the `gate-change` PR first, then S0.13, rebased.
- Renaming a file that isn't locked, or one the branch created, is unaffected: neither path is
  on `master`, or neither is owner-controlled.
- The fix was checked before the owner's PR exists: in a throwaway copy of the repository outside
  the working tree, with only that line changed, all 8 `@harness` scenarios passed, the 4 new
  and the 4 in `stop-hook.feature`. The real hook files were never changed.
