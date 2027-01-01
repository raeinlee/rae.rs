# ADR-0150: G-REDACT reads a page as its reader sees it

- Status: Proposed in the S4.16 PR (`gate-change/redact-markup`). Accepted when the owner merges it.
- Date: 2027-01-01
- Requirements: R-CNT-08
- Whitepaper: 0.21.3, §6.1, §6.4; no change to it
- Amends: ADR-0011 §4 (the search)

## Context

M4's recheck published a redacted organisation's name with one word in bold (`docs/qa/M4.md`, F3), and G-REDACT
passed: the page's source holds `Paper <strong>Moon</strong> Press`, never the whole name. S4.15 makes the build
refuse such content. The gate is the second, separate look, and it had the same gap.

## Decision

1. **Each `.html` file is read once more, without its tags.** An inline tag, MathML's included, leaves nothing in
   its place; any other leaves a space. The TeX kept beside a formula is left out, since no reader sees it.
   The readings ADR-0011 chose stay, so everything found before is still found.
2. **Names and texts are compared as they look:** invisible characters dropped, curly and straight apostrophes and
   quotation marks the same, and capitals, which write ß and SS alike. The build compares the same way (S4.15).
3. **A self-test patch** lists the mock entries' redacted names with the first letter in bold.

The check earns its place (ADR-0133): the mistake it catches can't be undone after publication, and if the build's own
check misses it, nothing else would notice.

## Not covered

- A name with no space between its words (ADR-0011), look-alike letters, part of a name, and text inside a picture.
- An image or a footnote mark in the middle of a name. The build's check finds those.

## Consequences

- No new false alarm on the repository's own builds.
