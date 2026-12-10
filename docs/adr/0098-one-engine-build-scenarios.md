# ADR-0098: Six more build-only scenarios run in Chromium only

- Status: Proposed in the `gate-change/one-engine-build-scenarios` PR (owner-directed
  `gate-change`). Accepted when the owner merges it.
- Date: 2026-12-11
- Amends: ADR-0059 §3 (which scenarios run in one engine).

## Context

ADR-0059 §3 runs scenarios that open no browser in Chromium only: every `@harness` scenario and
the build-only scenarios named in `ONE_ENGINE_SCENARIOS` (`gates/scripts/playwright-gate.ts`).
A build-only scenario builds the site and reads the build's exit code, output and files. That is
Node work, and it gives the same result in every engine. In Firefox and WebKit it builds the site
a second and a third time and checks nothing new.

S1.11 (PR #78) added six such scenarios. They ran in all three engines until the owner listed
them, as `docs/plan.md` noted. The list's only check was that each entry names an existing
scenario. Whether its steps open a page was left to review (ADR-0059, Consequences).

## Decision

### 1. The rule for listing a scenario

A scenario goes in `ONE_ENGINE_SCENARIOS` only if both hold:

- **It builds.** Its steps build the site and read the build's exit code, output or files.
- **It opens no page.** None of its steps takes a fixture that opens a browser page: `visitor`
  or `page`, or `context` or `browser`, which they are built on.

A scenario that builds and then opens a page stays in all three engines. Today that includes
`empty-states.feature`, `mock-content.feature`'s "A production build of the sample site succeeds
without the marker", `redaction.feature`'s "An entry that doesn't say whether its organisation is
named is redacted" and `posts.feature`'s "Maths and code in a post render without a script".

### 2. A test enforces it

`gates/tests/playwright-gate.test.ts` already checked that each entry's file, feature name and
scenario name match an existing scenario exactly. It now also checks the second condition for
each entry:

- It reads every step definition in `tests/bdd/steps/` with its pattern and the fixtures its
  callback destructures. A count check makes sure no definition is missed.
- It matches each step of the scenario to its definitions with the copy of
  `@cucumber/cucumber-expressions` that playwright-bdd itself uses (reached through
  playwright-bdd, so this adds no dependency), and with the regular expressions written as
  patterns.
- Each step must match exactly one definition, written inline, that takes none of those four
  fixtures. Otherwise the test fails, naming the step and the definition's file and line.

A second test runs the same check on "Maths and code in a post render without a script", and it
must find the `visitor` step there. So the check cannot pass by finding nothing.

### 3. Six additions

| Feature file | Scenario |
|---|---|
| `features/content/inline-math.feature` | Inline maths followed directly by a digit stops the build |
| `features/content/dates.feature` | A date that does not exist stops the build |
| `features/content/redaction-elsewhere.feature` | A redacted name in any other document stops the build |
| `features/content/redaction.feature` | A redacted name in the entry's own fields stops the build |
| `features/content/redaction.feature` | A redacted name in the entry's file name stops the build |
| `features/content/drafts.feature` | A post that doesn't say whether it is a draft is published |

Each one builds a copy of the sample site. Its steps take only `$testInfo` or no fixture at all.

## Consequences

- G-BDD runs 80 scenarios. All 80 run in Chromium, 59 in Firefox and WebKit (65 before), and 21 in
  Chromium only (15 before). Each engine still runs every scenario it must, and the gate checks
  the counts per engine as before.
- **CI time saved.** On master's last gauntlet run (run 48626712045), these six took 26.6 s of
  test time in the `bdd-firefox` job and 19.9 s in `bdd-webkit`. That is 46.5 s and 12 site builds
  less per run. Tests run in parallel, so each job's wall time shrinks by less than that. Locally,
  `pnpm gauntlet` saves the same 12 builds.
- A step that later starts to open a page in a listed scenario fails the gate's tests in G-UNIT,
  on every PR. It no longer relies on review. If a step calls a helper that opens a page without
  taking a fixture, the test does not see it. The steps get the browser only through fixtures, so
  such a helper would have to start its own browser.
- Whitepaper §6.1 says the build-only scenarios are the ones "ADR-0059 lists". The list is now
  ADR-0059's and this ADR's. The PR lists this under "Spec conflicts" for a later spec change.
