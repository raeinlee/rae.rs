# ADR-0121: The private preview warns about text the page doesn't show

- Status: Decided by the owner on 2026-12-23. Recorded in the S2.19 PR (`m2/s2.19-qa`).
- Date: 2026-12-23
- Change: none to the whitepaper or to protocol v1
- Whitepaper: 0.19.1, §4.4.5 (Markdown checks), §4.6 (private preview)
- Builds on: ADR-0107 (projection v1), ADR-0113 (private preview), ADR-0120 (repeated definitions)

## Context

§4.4.5 refuses HTML comments, raw HTML and link definitions no link uses, because each would be
published without showing on the page. M2's QA run found other text like that, which §4.4.5
doesn't list and the projection accepts: a footnote nothing refers to, words after a code block's
language, and a link with no text. Refusing them would change protocol v1, which is frozen.

## Decision

- The private preview warns the owner about such text, naming the file and the line. A warning
  never stops the preview, and nothing is refused at publication because of it.
- Protocol v1 and the documents it produces don't change.
- It is built in S5.7a, before the genesis rehearsal (S5.13) and so before any real publication.

## Consequences

- Publishing such text stays possible, by the owner's choice after a warning.
- The warning's wording, if a page shows it, comes from `site.yml` like all copy (§2.3).
- Rejected: refusing it at publication (a protocol change), and leaving it unmentioned.
