# ADR-0007: Mutation testing, golden outputs and the snapshot rule

- Status: Proposed in the S0.3b PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Amended by: ADR-0129 (the snapshot rule covers golden snapshots only)
- Slice: S0.3b (`m0/s0.3b-mutation-golden`)

## Context

S0.3b adds two gates (§6.1):

- G-MUT: Stryker's mutation score is at least 90 for `crypto`, `chain` and `ec`, and at least 80
  for `ascii` and `bloom`. Incremental on PRs, full nightly.
- G-GOLD: golden outputs match exactly. Updates need the `snapshot-update` label.

§2.4 adds two rules: no mutant is marked equivalent without an entry in
`gates/equivalent-mutants.md`, and no snapshot is updated without the label and a one-line reason
per snapshot. `docs/plan.md` adds that code under `src/lib/` outside the five areas uses the lower
score (`mutation.other`, 80), that adding a snapshot needs no label, and that the snapshot rule
also serves G-VIS (S0.4b). It asks for this ADR. Everything here locks on merge.

## Decision

### 1. Stryker's settings: `gates/stryker.config.json`

- **What is mutated:** every script file under `src/lib/` (the extensions G-CODESIZE measures).
- **Which tests run:** Stryker's Vitest runner with `gates/vitest.config.ts` (ADR-0006), in
  "related" mode, so only tests that import the mutated code run. The gate scripts' own tests
  never do.
- **Per-test coverage** (`perTest`): each mutant runs only the tests that reach it.
- **The runner is named in `plugins`.** Stryker finds plugins next to its own package, and pnpm
  keeps each package's dependencies apart, so without this Stryker found no test runner.
- **What Stryker copies to its sandbox.** Stryker doesn't read `.gitignore`. `ignorePatterns` keeps
  out `.human/` (the owner's notes, which no tool opens), `.claude/`, and generated or cached
  folders.
- **Incremental state** lives in `.cache/state/stryker-incremental.json`, which CI caches from the
  branch, then from `master` (ADR-0002 §5).
- Stryker's own `break` threshold is off. The gate judges scores against `gates/thresholds.json`.

### 2. G-MUT: `gates/scripts/mutation-score.ts`

- **When.** On the `pr` profile it runs incrementally: results for unchanged code and tests are
  reused. On the `nightly` profile (S0.8) it adds `--force`, so every mutant runs again. The
  manifest lists both profiles now, because it locks on merge.
- **Areas.** A file's area is its first folder under `src/lib/`: `crypto`, `chain`, `ec`, `ascii`
  or `bloom`. Anything else in `src/lib/` (another folder, or a file directly in it) is `other`.
- **Score.** Detected (killed or timed out) divided by detected plus undetected (survived or not
  covered), in percent: Stryker's mutation score. Mutants that don't compile or crash at load,
  and mutants ignored by a disable comment, don't count. An area with no countable mutant has no
  score and passes. Each area is compared with `mutation.<area>` in `gates/thresholds.json`.
- **It also fails when:** Stryker writes no report, reports no mutants in `src/lib/`, or exits
  non-zero with no other problem to explain it.
- **For the gate report:** `value`, for example `crypto 100, chain 100; 112 mutants, 112 reused`;
  `metrics` named like the limits (`mutation.crypto`), for the ratchet; the counts per area; and
  every surviving mutant with its file, line, mutator and replacement, for the report's top 10
  (S0.7).
- **Reused results** are read from Stryker's log line "N of M mutant result(s) are reused". Its JSON
  report doesn't record them. Colour codes are removed first.

### 3. Disable comments and `gates/equivalent-mutants.md`

- **A disable comment** is a comment in a script file under `src/` that contains "Stryker
  disable", with or without `next-line`, followed by mutator names or `all`. The gate finds it
  anywhere in the comment and in any letter case, which is broader than Stryker itself.
  `Stryker restore` only switches mutants back on, so it is not one.
- **An entry** is a level-3 heading, `### <file>: <Mutator>, <Mutator>`, followed by the reason.
  Headings inside fenced code blocks don't count, so the file can show an example. A heading
  that doesn't fit the pattern, or an entry without a reason, fails the gate.
- **Matching.** A comment is covered when the entries for its file name every mutator it disables,
  or `all`. A comment that disables `all` needs an entry with `all`. Line numbers are not part of
  the match, so editing other code in the file doesn't break an entry.
- G-SUPPRESS still requires an `ADR-NNNN` on the comment's own line (ADR-0005). Two gates, two
  checks.
- The file has no entries. The owner adds them in `gate-change` PRs.

### 4. G-GOLD and the snapshot rule

- **Golden files.** `tests/golden/` uses Vitest file snapshots (`toMatchFileSnapshot`) under
  `__snapshots__/`, so each snapshot is a plain file the owner can read: the bit grids are text.
  G-GOLD runs the `golden` project with `--update=none` (ADR-0006), so a missing or different
  snapshot fails and the gate never writes one. A new snapshot is committed with its test.
- **The snapshot rule** (`gates/scripts/snapshots.ts golden` for G-GOLD, `… visual` for G-VIS):
  - It guards `tests/golden/**/__snapshots__/**` (golden) and Playwright's baseline folders,
    `tests/e2e/**/*-snapshots/**` (visual).
  - It compares the working tree with the PR's base commit, from the event file. Outside a PR,
    it compares with where the branch left `master`, uncommitted changes included. Without
    either, it fails.
  - A guarded file that is modified, deleted, changes type, or is renamed away needs the
    `snapshot-update` label **and** a line in the PR description that starts with the file's
    path, then `:`, `-`, `–` or `—`, then the reason (a leading bullet and backticks are fine).
    Additions and copies need neither.
  - Outside a PR there is no label, so a changed snapshot fails locally. That is intended: the
    gauntlet should agree with CI.
  - G-GOLD has two steps. The rule's step adds its findings to the result the test step wrote.

### 5. Tests that bite: what the first runs found

The first mutation run scored crypto 92.59 and chain 97.05, with seven survivors:

- six were error messages, and range checks whose errors a built-in check happened to raise too.
  The tests checked only the error's type. `tests/unit/errors.test.ts` now checks each message;
- one was an equivalent mutant: in the loop that fills a `Uint8Array`, `<` and `<=` behave the same,
  because writing past a typed array's end does nothing. `hexToBytes` now builds its bytes from a
  length, with no loop bound to mutate.

Both areas now score 100, with 112 mutants. A full run takes about 45 seconds on this machine; a
run with nothing changed reuses all 112 results and takes about 5.

### 6. Dependencies

`@stryker-mutator/core` and `@stryker-mutator/vitest-runner` 10.1.1 (ADR-0001, Apache-2.0), as
development dependencies. Options were checked on 2026-11-29 against Stryker 10.1.1's installed
JSON schema, its Vitest runner's options, and its source for disable comments
(`directive-bookkeeper.js`) and incremental mode (`incremental-differ.js`).

## Consequences

- Each new area under `src/lib/` (`ec` in M3, `ascii`, `bloom`) is scored as soon as it has code.
- A surviving mutant either gets a test that kills it, or the owner adds an entry and the code gets
  a disable comment with an ADR reference.
- G-VIS (S0.4b) reuses the snapshot rule without changing it.
- Until the owner creates the `snapshot-update` label (S0.6b), no PR can change a snapshot.
