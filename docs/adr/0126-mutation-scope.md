# ADR-0126: Mutation testing covers the protocol core and two privacy files, nightly

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-23
- Requirements: none changed
- Change: whitepaper 0.20.0, §2.1 (P4, P5), §6.1, §6.2, §6.5 to §6.7, §8 (M3, M6, M7), §10
- Amends: ADR-0007 (what is mutated, and when), ADR-0116 (G-MUT on PRs, pushes and the daily run)
- Keeps: ADR-0052 (undetected results run fresh), ADR-0119 (each file meets its area's limit)

## Context

G-MUT mutated all of `src/lib/`: 3,105 mutants. Without saved results it took 33 minutes of PR #134's
CI run (51275252815), while every other job ended within 5. That is too much for a personal site. The
owner approved a smaller scope on 2026-12-23.

## Decision

1. **Scope.** Stryker mutates `src/lib/crypto/`, `snapshot/`, `chain/` and `ec/`, whose mistakes can't be
   fixed after publication, at 90 per area and per file. It also mutates `src/lib/content/redaction.ts`
   and `prepare.ts`, because a privacy leak can't be undone, under the existing `mutation.other` limit
   of 80. Nothing else. A test fails if one of these folders or files is renamed away.
2. **Nightly only.** G-MUT leaves the `pr` profile, so no PR, push or daily run starts it, and neither
   does `pnpm gauntlet`. `node gates/run.mjs --only G-MUT` still runs it anywhere.
3. **The ratchet's code and every limit stay.** G-RATCHET already lists a score as not measured when
   its gate is not part of the run. The limits for `ascii` and `bloom` stay in `gates/thresholds.json`,
   marked as no longer measured, because removing a limit fails the ratchet.
4. **Saved state.** Only G-SELF's `selftest-rest` job, on `gate-change` PRs, still restores Stryker's
   incremental file, to prove the G-MUT patch without two full runs. The nightly run writes that file,
   starting from none. Stryker carries old results of files it no longer mutates into its report, so
   the gate leaves out every file outside the scope.
5. **Before the first real publication** the latest nightly run on `master` must be green and cover the
   commit the owner adopts (§6.1).

## Consequences

What we give up:

- **A weak test in the four areas or the two privacy files may show up only the next morning,** after
  its PR has merged. G-UNIT, G-KAT, G-GOLD and G-COV still block the PR.
- **The rest of `src/lib/` is no longer mutated:** `ascii`, `bloom` and the other content code, Markdown,
  images, pages, preview and design. Coverage there shows that code ran, not that a test would notice a
  mistake.
- **Mutation scores no longer ratchet.** Pushes to `master` measure none, so there is no baseline. An
  area can slip from 100 to its limit without failing. The nightly run enforces the limits only.
- **The gate report on a PR no longer lists surviving mutants.** They are in the `nightly-reports`
  artifact.

Nothing changes for any other gate, for coverage, or for the 1,000 cases per property.

Rejected:

- Removing the unused limits: G-RATCHET would need an exception.
- Dropping Stryker's incremental mode: it would remove code, but each G-SELF run on a `gate-change` PR
  would run every mutant twice.
