# ADR-0141: One plain-text rule for each published document

- Status: Proposed in the S4.12 PR (`m4/s4.12-missing-document`). Accepted when the owner merges it.
- Date: 2026-12-31
- Requirements: R-CNT-02, R-CRY-09
- Whitepaper: 0.21.3, §3.1, §3.2; no change to it
- Amends: ADR-0135, decision 3 (one rule, `/*.md`, for every Markdown address)

## Context

M4's QA found that a missing address ending in `.md` answers 404 as plain text, so a browser shows the
source of the not-found page (`docs/qa/M4.md`, F1). Cloudflare picks the rules of `_headers` by the address
asked for. It offers no rule for a status and no exception to a wildcard, so `/*.md` covers the 404 too.
A Worker script could tell the two apart, but the site is static files only (R-NFR-06, G-HEADERS).

## Decision

1. **The build writes one rule for each Markdown document it publishes,** by exact address, into
   `dist/_headers`. `public/_headers` keeps only the rule for every path.
2. **A build that would need more than 100 rules stops,** and says why. Cloudflare reads 100 and skips the
   rest, and the skipped documents would lose their type in silence.

## Consequences

- A mistyped or old document address shows the not-found page, with status 404.
- **Room for 99 Markdown documents,** posts and work entries together. The mock site has 13. A private preview counts its drafts too, so it stops first, before a publication does.
- Near the limit, the choice is between returning to the wildcard, which brings this fault back, and
  whatever the host offers by then. Nothing about a document's bytes or hash depends on it.
