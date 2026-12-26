---
paths:
  - "tests/**"
  - "gates/tests/**"
  - "features/**"
---

# Tests and feature files

Tests are what the owner trusts instead of reading code (whitepaper §2). They only ever get
stronger. This file summarizes the whitepaper and CLAUDE.md; where they differ, they win.

## Test first

- In the strict tier (every code folder except the light tier's), write the failing test before
  the code: a unit or property test, a known-answer test, or a Gherkin scenario. Run it and see
  it fail before writing the code, and put the failing output in the PR's Evidence (P3). The
  pre-commit hook rejects a red commit; never bypass it.
- Mutation testing (G-MUT) runs nightly, on no PR (ADR-0126). When `src/lib/crypto/`, `snapshot/`,
  `chain/` or `ec/`, or `redaction.ts` or `prepare.ts` in `src/lib/content/`, or their tests change,
  run `node gates/run.mjs --only G-MUT` before the PR. Nothing else is mutated.
- The light tier (`src/components/`, `src/layouts/`, `src/islands/`, `src/styles/`, `src/pages/`
  except `src/pages/verify/`; `gates/scripts/tiers.ts` names them) has no test-first rule. Its
  smoke scenarios (G-BDD) and preview evidence (§6.7) accept it, and it isn't mutated. Islands stay
  thin wiring: logic that can be tested without a browser goes in `src/lib/`, in the strict tier.
- A trust signal (a verification state, a warning, a draft marker) needs an explicit behavior test
  that it is there and visible, in either tier. A look at the preview never replaces it (ADR-0129).
- Use the preview to choose a design. Reuse existing smoke scenarios for appearance-only
  refinements (§6.7). A new interaction or a changed behavior needs scenario coverage.
  Stabilize the chosen result once per coherent change.
- New behavior a visitor can see gets a scenario in `features/`, tagged with its `@R-…` IDs from
  `docs/requirements.yml`. Harness behavior is tagged `@harness`. Any other `@R-…` tag fails
  G-TRACE.

## Keep the suite fast

- A browser scenario costs up to 1.5 seconds of CI in each of three engines, and one that builds the
  site can take 20. Write one for what a visitor does or must be able to trust. Test the variants,
  edge cases and file contents in Vitest (ADR-0133).
- Don't write a scenario for something a gate already checks on every page or on the whole chain.

## Never weaken a test

- No `.skip`, `.only` or `.todo`, and no Gherkin tag that skips, focuses or expects a failure
  (`@skip`, `@only`, `@fixme`, `@fail`). G-LINT and G-BDD fail them.
- Never delete or loosen an existing test, assertion or scenario. Lower no threshold and widen no
  coverage or mutation exclude.
- A feature file on `master` is accepted and locked. Behavior changes go in a separate
  `spec-change` PR the owner opens. Write new scenarios in new feature files.
- A gate script's tests also run it from the command line, the way its manifest does, with and
  without `$GATE_RESULT`. A new gate script reaches 100% statements, branches and functions:
  G-RATCHET compares repo coverage with `master` on Linux only, so a drop shows up only in CI.

## Golden snapshots

- Adding a new golden snapshot is fine.
- Changing or deleting an existing one needs the `snapshot-update` label and a one-line reason
  per file in the PR description (G-GOLD). Never update them just to make a test pass.
- No gate compares screenshots (ADR-0129). Don't add visual snapshots.

## Copy comes from site.yml

- Every string a visitor reads or hears comes from `site.yml`, accessible labels (`aria-label`,
  `alt`, titles) and status words included (§2.3, OD-5).
- Tests read expected strings from the same file (`loadSite()`; the mock twin is
  `src/content/_mock/site.yml`) or assert on structure. Never hard-code copy in a test or a step.
- Sample content for tests is mock content: under `src/content/_mock/` or `tests/`, marked
  `mock: true`, and never something that could pass as the owner's words. The one exception is
  the production sample site under `tests/fixtures/sample-site/`: fictional, not mock-marked
  (a production build of it must succeed, R-CNT-10), and never deployed.

## Where tests go

| What | Where | Gate |
|---|---|---|
| Unit and property tests | `tests/unit/`, `tests/property/` | G-UNIT, G-COV |
| Known-answer vectors | `tests/kat/` | G-KAT |
| Golden outputs | `tests/golden/` | G-GOLD |
| Gherkin scenarios | `features/`, steps in `tests/bdd/steps/` | G-BDD, in Chromium, Firefox and WebKit; scenarios that open no browser in Chromium only (ADR-0059) |
| Browser checks | `tests/e2e/`; G-FIT's spec and config in `gates/e2e/` (owner-controlled, ADR-0066) | G-NOJS, G-A11Y, G-FIT |
| Gate script tests | `gates/tests/` | G-UNIT, G-COV |

- Property tests take their run count from `gates/thresholds.json`; every property runs at least
  1,000 cases (G-UNIT).
- Every scenario that opens a browser runs in every engine, so a step must not depend on one
  browser or on state left by another scenario. Steps that need a repository or a build work in a
  temporary copy, never in the real working tree.
- Scenarios that open no browser run in Chromium only (ADR-0059): every `@harness` scenario, and
  the build-only scenarios listed in `ONE_ENGINE_SCENARIOS` in `gates/scripts/playwright-gate.ts`.
  Never make a listed scenario's steps load a page (the `visitor` or `page` fixture). Write a new
  scenario for that, so it runs in all three engines.
