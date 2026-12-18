# ADR-0114: Three private-preview scenarios run in Chromium only

- Status: Proposed in the `gate-change/one-engine-private-preview` PR (owner-directed
  `gate-change`). Accepted when the owner merges it.
- Date: 2026-12-19
- Amends: ADR-0098 §3 (the scenarios listed in `ONE_ENGINE_SCENARIOS`).
- Builds on: ADR-0059 §3, ADR-0098 §1 and §2, ADR-0113 (the private preview).

## Context

S2.9 (PR #104, ADR-0113) added `features/publication/private-preview.feature`, with four
scenarios. They all ran in all three engines. Three of them never open a page: they build the
site, start the preview server and send it HTTP requests from Node, or read the build's files and
output. In Firefox and WebKit they build the site again and check nothing new.

## Decision

### 1. The rule is ADR-0098's

Each scenario was checked against ADR-0098 §1: it builds, and none of its steps takes `visitor`,
`page`, `context` or `browser`. One step starts the preview server and another sends it requests
with Node's `http` module. Neither involves a browser, so both are allowed. The test of ADR-0098
§2 checks each entry, unchanged.

"A draft renders, marked, under the base path only" opens the draft in a browser (`visitor`), so
it stays in all three engines.

### 2. Three additions

| Feature file | Scenario |
|---|---|
| `features/publication/private-preview.feature` | Another path or host answers 404 without saying whether a page exists |
| `features/publication/private-preview.feature` | A draft's document equals the one production would publish |
| `features/publication/private-preview.feature` | A private build that could reach the network refuses to run |

Their steps take only `$testInfo` or no fixture at all.

### 3. G-SELF

ADR-0098 added and changed no G-SELF patch, and neither does this ADR. No patch touches
`gates/scripts/playwright-gate.ts`, so no patch's context moved.

## Consequences

- G-BDD runs 88 scenarios. All 88 run in Chromium, 64 in Firefox and WebKit (67 before), and 24
  in Chromium only (21 before). The gate still checks each engine's count.
- Each run of the gauntlet starts the preview server, which builds the site, four fewer times,
  and runs four fewer other builds (two production builds and two refused private builds),
  across the Firefox and WebKit jobs.
- Whitepaper §6.1 names `ONE_ENGINE_SCENARIOS` and cites ADR-0059 and ADR-0098. The text stays
  true; a later spec change may add this ADR to the citation.
