# ADR-0075: Copy coverage, and G-COPY

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §2.3, §3.1 (R-CNT-12), §6.1, §6.4
- Supersedes: nothing. It makes M0's rule "every visitor-facing word comes from `site.yml`"
  executable; until now only tests that read their strings from `site.yml` checked it.

## Context

Every block commits to the documents of one public state. That commitment means something only
if what visitors read comes from those documents, and not from words hard-coded in components or
from another content path. A test per page can't show that nothing escaped.

## Decision

1. **Editorial text** is every natural-language word a visitor can read or hear: text nodes,
   `alt`, `title`, `aria-label`, `aria-description`, `placeholder`, `<title>`, the meta
   description, Open Graph and Twitter tags, string values in JSON-LD, and feed text. It comes
   only from committed documents: the collections, `site.yml` (with placeholders such as
   `{height}`), and the genesis message.
2. **Structural output** is derived by code from committed data or from the protocol: hashes,
   heights, numbers, ISO dates, URLs and paths; HTML, CSS and SVG structure, fingerprints and
   ASCII glyphs; markup for math and code generated from committed Markdown; JSON keys, `@type`
   and language codes; and command lines and protocol names from a short, owner-approved
   allowlist kept in `gates/`. Code renders data only in locale-neutral forms (ISO dates,
   digits).
3. **G-COPY** (new, engineering):
   1. prepare the mock tree in a pseudo-localized form: every editorial string has each letter
      replaced by a look-alike letter, keeping its length, its validity and its redaction
      semantics;
   2. build the site, once with the full mock tree and once with empty collections, so the empty
      states are scanned too;
   3. scan every visitor-readable text node and attribute in `dist/`, in the feeds and in the
      JSON-LD;
   4. fail on any word that is neither pseudo-localized nor matched by the structural allowlist
      for its position.
4. **The look-alike letters** have no Unicode decomposition and form exact case pairs, so no
   normalization step or case comparison turns them back into ASCII.
5. **Self-test patch:** a visible word hard-coded in a component.
6. The gate and its allowlist land in the gate-change of the slice that builds the editorial
   boundary.

A prototype on today's mock site scanned about 25,000 words and found no hard-coded copy. Every
remaining ASCII word was structural: about 6 position rules (for example, RSS dates follow
RFC 822) and about 10 allowlist entries (for example, `robots.txt` directives). That fits the
"short" allowlist this ADR requires.

## Consequences

- Completeness, meaning that nothing rendered comes from outside the committed snapshot, is an
  engineering guarantee from G-COPY and from the build reading only its prepared root. It is
  never presented as cryptographic (§4.7).
- A new content type needs preparation rules in the spec, or its words fail G-COPY.
- Words in scripts other than Latin aren't pseudo-localized. G-COPY accepts them only where they
  occur in the prepared mock text.
