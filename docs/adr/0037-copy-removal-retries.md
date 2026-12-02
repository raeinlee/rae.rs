# ADR-0037: Retry transient failures when removing temporary copies

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Change: `gate-change` (`gate/repro-rm-retries`), directed by the owner.
- Touches: `removeCopies` in `gates/scripts/repro.ts` (G-REPRO, ADR-0022), used by the harness
  scenarios (`features/harness/`), G-REPRO, G-MOCK and the site-build steps.

## Context

The harness scenarios (`stop-hook.feature`, `locked-renames.feature`) work in a temporary copy of
the repository, `<tmpdir>/g-harness-XXXXXX`, made by `cleanCopy` and deleted after each scenario
by `removeCopies`. Twice, in G-BDD (once in Firefox, once in Chromium), the deletion failed:

    Error: ENOTEMPTY, Directory not empty: '<tmpdir>/g-harness-XXXXXX'
        at gates/scripts/repro.ts:217  (rmSync(dir, { recursive: true, force: true }))

Both runs passed when run again. `rmSync` with `recursive: true` empties a folder and then removes
it. If another process writes a new file into the folder in between, the removal fails with
ENOTEMPTY (or EBUSY on a file that is still open). Processes started in the copy (the Stop hook,
git, a build and the tools they spawn) can still be writing for a moment after the step that
started them has returned. `force: true` only ignores paths that don't exist, so it doesn't cover
this.

Every temporary copy is deleted by `removeCopies`. No other code in `gates/` or `tests/` deletes
these copies. Other `rmSync` calls in `gates/` delete report folders and gate scratch folders,
not copies, and have not failed this way. They are left unchanged.

## Decision

`removeCopies` passes `maxRetries: 3, retryDelay: 100` to `rmSync`. On EBUSY, EMFILE, ENFILE,
ENOTEMPTY or EPERM, Node waits and walks the tree again, three more times (the wait grows by
100 ms each try, so up to about 0.6 s in all), before giving up. The same paths are deleted as
before, and an error that persists is still thrown. Nothing is swallowed.

`removeCopies` also takes the remover as an optional second argument, `rmSync` by default, so a
unit test can check what it is asked to do. No caller changes.

## Consequences

- A copy that is still being written to is deleted once the writer stops, so the scenarios no
  longer fail on a race that has nothing to do with what they test.
- A copy that really can't be deleted still fails the run, about 0.6 s later than before.
- The fix is in the copy helper, so G-REPRO, G-MOCK and the site-build steps get it too.
