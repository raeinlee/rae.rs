# ADR-0101: Claude Code's read denial, and the check that strict code imports no light code

- Status: Proposed in the `gate-change/read-deny-and-light-tier` PR (owner-directed
  `gate-change`). Accepted when the owner merges it.
- Date: 2026-12-14
- Whitepaper: 0.13.1, §6.1 (G-LINT, "Two tiers of rigor"), §6.4, §6.7
- Implements: ADR-0100 (decision 2, the read denial) and ADR-0099 (the tiers' direction rule).

## Context

ADR-0100 moved coding agents into the Owner account and asked for Claude Code's settings to deny
them the store, `~/.ssh/` and the exchange folder. ADR-0099 split the code into a strict and a
light tier and asked for a check that strict code never depends on light code. The owner asked
for both in one `gate-change`.

What the light tier needs from the gates was already in place:

| Gate | On light-tier folders before this PR | What ADR-0099 asks | Change |
|---|---|---|---|
| G-MUT | not run: Stryker mutates `src/lib/**` only | not run | none |
| G-COV, `src/lib/**` limits (98%) | not measured: no light folder is under `src/lib/` | not measured | none |
| G-COV, whole-repo limit (90%) | measures light script files | keeps measuring them (owner, 2026-12-13) | none |
| G-CODESIZE | `src/lib/**` only | unchanged | none |
| G-BDD, G-VIS, G-LH, G-JS, G-A11Y, G-HTML, G-LINK, G-FIT, G-NOJS | run on every page | unchanged: the budgets visitors feel stay strict | none |
| G-LINT, G-TYPE, G-SUPPRESS | every file | unchanged | adds the tier check (below) |
| Test first (P3) | required everywhere by `CLAUDE.md` and `.claude/rules/testing.md` | strict tier only | guidance updated |

So no limit in `gates/thresholds.json` changes, and no exclude widens.

## Decision

### 1. The tier check, in G-LINT

`gates/scripts/tiers.ts` names the light-tier folders in one place: `src/components/`,
`src/layouts/`, `src/islands/`, `src/styles/` and `src/pages/`, with `src/pages/verify/` taken
back as strict. Every other code file under `src/`, `scripts/`, `signer/`, `ops/` and `tools/` is
strict. That includes folders nobody has named yet, so misplaced code meets the stricter rules,
never the looser ones.

A strict file fails if it imports a light-tier file, through `import`, `import type`,
side-effect imports, re-exports, `import()` or `require()`, by a relative or root-relative path.
In `.astro` files the frontmatter and every `<script>` are read. Tests (`tests/`) and gate
scripts (`gates/`) are not tier code: a test may import the light code it tests.

G-LINT runs it as a third step, after Biome and the Biome pin check. One new G-SELF patch proves
the wiring: `G-LINT--strict-code-imports-light-code.patch` adds a file under `src/lib/` that
imports a component.

The queued brief asked for two more patches. Both are already proven:
- strict code below its mutation or coverage limit: `G-MUT--pow-tests-without-assertions` and
  `G-COV--untested-branch` run on every `gate-change` PR, and nothing in their scope changed;
- a light-tier file outside the named folders counts as strict: the check's unit tests cover it
  (`src/widgets/` is strict), and it uses the same code path as the patch above.

A third patch for each would add CI time and prove nothing new.

### 2. The read denial, in `.claude/settings.json`

`permissions.deny` gets `Read(...)` and `Edit(...)` rules for `~/vpw/**`, `~/.ssh/**` and
`//Users/Shared/vpw-exchange/**`. Claude Code applies `Read` rules to its file tools (Read, and
best effort Grep and Glob) and to the shell commands whose paths it can read (`cat`, `head`,
`tail`, `sed` and the like). The `Edit` rules cover the editing tools, NotebookEdit included.
Checked in the session that added them: the Read tool on each of the three paths, and `cat` on
the store, were all refused.

**Claude Code's Bash sandbox stays off.** It would also cover commands whose paths Claude Code
can't read, such as scripts that open files themselves. But turning it on changes every shell
command agents run:
- network access goes through an allowlist, which `pnpm install`, `gh`, `git push` and
  Playwright's downloads would each need;
- writes outside the working folder are refused, and caches such as pnpm's store and
  Playwright's browsers live there.

Claude Code's documentation also says the sandbox is not a security boundary. The owner can turn
it on later without changing anything else.

## Consequences

- A strict file that imports light code fails G-LINT, locally in the pre-commit hook and in CI.
  The check reads 24 strict files today and finds no import to fix.
- Light-tier code is accepted by its smoke scenarios and visual checks, without test first.
  Strict code keeps every rule.
- The read denial binds Claude Code only, and not a script that opens a denied file itself.
  ADR-0100 lists what remains.
- The light-tier folder list is in code (`gates/scripts/tiers.ts`), owner-controlled. Changing it
  is a `gate-change`, and the whitepaper's §6.1 list must change with it.
