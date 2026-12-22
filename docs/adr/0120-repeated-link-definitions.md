# ADR-0120: A label's second link definition is one no link uses

- Status: Proposed in the S2.21 PR (`m2/s2.21-repeated-definitions`). Accepted when the owner merges it.
- Date: 2026-12-23
- Change: none to the whitepaper
- Whitepaper: 0.19.1, §4.4.5 (Markdown checks)
- Builds on: ADR-0079 (projection v1), ADR-0107 (projection v1 in TypeScript)

## Context

§4.4.5 refuses "a link reference definition that no link uses", so that no private note is
published without showing on the page. The code asked whether a link used the *label*. In CommonMark
the first definition of a label wins, so a second one with the same label is never used, yet it
passed. M2's QA run found it (`docs/qa/M2.md`, F2).

## Decision

A second definition of a label is refused, whatever it holds, even when it repeats the first. Labels
are compared as CommonMark compares them.

## Consequences

- This corrects the code to §4.4.5's text. Protocol v1 doesn't change, and no real document
  has been published.
- Footnotes and other text the page doesn't show are not covered: §4.4.5 doesn't list them.
