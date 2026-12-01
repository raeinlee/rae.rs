# ADR-0023: Harness guidance files and the Stop-hook scenarios

- Status: Proposed in the S0.10 PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.10 (`m0/s0.10-harness-guidance`)

## Context

Whitepaper §6.7 puts three guidance files in the harness: path-scoped rules in `.claude/rules/`
and the verifier subagent in `.claude/agents/verifier.md`, which runs the §6.6 QA procedure.
§0.7 asks for current documentation, not memory. The plan adds Gherkin scenarios for the Stop
hook (`@harness`), run against a temporary copy of the repository. The spec doesn't say which
frontmatter the files use, how the verifier drives a browser, or how a scenario can show that a
tree that already passed "ends the turn without re-running the checks".

Current documentation, read on 2026-12-01:

- Rules: <https://code.claude.com/docs/en/memory> ("Path-specific rules"). `paths` is the only
  frontmatter field Claude Code reads from a rule: a YAML list of globs relative to the project.
- Subagents: <https://code.claude.com/docs/en/sub-agents> ("Frontmatter reference"). Only `name`
  and `description` are required; `tools` limits the tools. The body becomes the subagent's system
  prompt, and it runs in its own context window.

## Decision

1. **Rules.** `crypto.md` (`paths`: `src/lib/crypto/**`, `src/lib/chain/**`) carries the §4.4
   formats and the P6/P9 rules. `testing.md` (`paths`: `tests/**`, `gates/tests/**`,
   `features/**`) carries test first, no `.skip`/`.only`/`.todo`, the snapshot rule, and copy read
   from `site.yml` (OD-5). Each uses only `paths`. They summarize the spec and never override it:
   the whitepaper and the gates win.
2. **Verifier.** Frontmatter `name`, `description` and `tools: Read, Grep, Glob, Bash, Write`:
   no edit tool, so it writes its report and doesn't change code. Its body has one section per
   §6.6 step and one for the OD-6 check. It is given the milestone and a preview URL, treats the
   site as a black box (no reading `src/`, `gates/scripts/` or `scripts/`), and writes only
   `docs/qa/M<n>.md`, plus scratch files in the ignored `test-results/verifier/`. Browser checks
   (§6.6 step 3) use the repository's Playwright with the gates' browsers; 200% zoom is a 640 px
   viewport at device scale factor 2, and the throttled network is Chromium's CDP
   `Network.emulateNetworkConditions`.
3. **Stop-hook scenarios** (`features/harness/stop-hook.feature`). Each scenario makes a clean copy
   of the repository with G-REPRO's `cleanCopy` (the files git tracks or would add, with linked
   packages and no caches; ADR-0022), commits it as `master`, branches, makes the change the
   scenario names, and runs the copy's `.claude/hooks/stop-gate.sh` with the JSON input Claude Code
   sends. `CLAUDE_HARNESS_UNLOCK`, `HARNESS_BASE_BRANCH` and `CLAUDE_PROJECT_DIR` are removed from
   its environment. The copy is removed after the scenario.
   - Type error: a new file under `src/lib/` assigns a string to a `number`.
   - Lint warning: an unused variable, a warning whose fix Biome counts as unsafe, so `fix`
     leaves it.
   - Locked file: a committed change to `CLAUDE.md`, which is on `master` in the copy.
   - Already passed: the hook first runs for real (fix, lint, typecheck, fast tests) on a tree
     with a correct new file. Then it runs again with `pnpm` and `npm`, the only ways it runs a
     check, replaced by commands that always fail. It must still end the turn: any check that ran
     would have failed it.
4. **All three engines.** The scenarios touch no browser, but G-BDD requires every scenario in
   Chromium, Firefox and WebKit, so they run three times, each in its own copy.

## Consequences

- The scenarios run the hook's real scripts in a real git repository, so a change to the hook or
  to the `fix`/`lint`/`typecheck` scripts that stops it blocking shows up in G-BDD.
- G-BDD takes longer: each run of the hook in a copy costs the type check, a few seconds.
- `.claude/rules/` and `.claude/agents/` lock on merge like the rest of `.claude/` (§2.4).
