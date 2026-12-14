# ADR-0107: Projection v1 in TypeScript: its parser, its unit and what idempotence needs

- Status: Proposed in the S2.5 PR (`m2/s2.5-projection`). Accepted when the owner merges it.
- Date: 2026-12-14
- Change: none to the whitepaper; decision 4 is the owner's (2026-12-14) and asks for a
  `spec-change` to R-CNT-01
- Whitepaper: 0.17.0, §3.1 (R-CNT-01), §4.4.1, §4.4.5, §4.4.11
- Builds on: ADR-0079 (projection v1), ADR-0039 (the Markdown pipeline)

## Context

S2.5 writes `src/lib/snapshot/project.ts` from §4.4.5, with the §4.4.11 documents as known
answers. Four questions came up that §4.4.5 doesn't answer, or answers in two places that don't
agree.

1. The Markdown checks (HTML comments, raw HTML, unused link reference definitions, all outside
   code) need a Markdown parser. The checks only mean something if they read the body the way the
   site renders it: CommonMark with GFM (on by default in Astro) and `remark-math`, the site's
   math syntax. With GFM, `[^1]: …` is a footnote, not a link reference definition, and inside
   `$…$` an angle bracket is math, not HTML.
2. §4.4.5's text rules apply to the source text. A YAML escape in a double-quoted string, such as
   `"\u0085"` or `"é"`, writes into a value a character those rules would have refused or
   normalized. JCS writes it back raw, so the document would fail the text rules, or change, when
   projected again. That breaks the idempotence §4.4.5 requires. The property tests found both cases.
3. §4.4.5 says a redacted work entry's document has no `org`, as §4.4.11's `work/test-entry.md`
   shows. But R-CNT-01's schema requires `org`, so that document fails when projected again. This
   too breaks idempotence. The property tests found it.
4. `project(root, mode)` in §4.4.5 covers both eligibility (which paths a mode reads) and turning
   each source into a document. The plan gives eligibility to S2.6 (the preparation step) and the
   document rules to S2.5.

## Decision

1. **The parser.** The projection parses a body with `unified`, `remark-parse`, `remark-gfm` and
   `remark-math`. They become direct dependencies, pinned to the versions the site's renderer
   already installs (`unified` 11.0.5, `remark-parse` 11.0.0, `remark-gfm` 4.0.1), so no new code
   enters the dependency tree. They run at build time and ship nothing to visitors (P9).
2. **Escaped characters follow the text rules.** Every string value, at any depth and in every
   source (`site.yml` included), is normalized to NFC. It fails on an unpaired surrogate, U+FFFE,
   U+FFFF, or a control character other than LF, the rules for text outside a Markdown body. This
   only refuses sources whose documents would not project again. It changes no bytes the
   projection accepts.
3. **A redacted work entry may omit `org`.** When `orgVisibility` is `"redacted"` (or absent, which
   means redacted), the projection accepts the entry without `org`. A named entry still needs it.
   This is the owner's choice (2026-12-14) among three options; the others were a `spec-change`
   first, and dropping redacted entries from idempotence. Output bytes are unchanged, and so is
   §4.4.11. The Astro collection schema still requires `org` until the single root (S2.7) builds
   from projected documents. R-CNT-01 should say "`org` (required when named)": the owner opens
   that `spec-change`.
4. **The unit is one source file.** `projectSource(path, bytes)` maps one allowlisted path to its
   document, or fails, naming the file and the cause. It refuses any path outside the allowlist,
   `drafts/` included, an id outside §4.4.3's grammar, and a `draft` key in any mode. The
   preparation step (S2.6) decides which files a mode reads, and refuses mock entries in
   production and an id found both in the tree and in `drafts/`.
5. **JCS for now.** Over the profile, JCS is `JSON.stringify` with sorted keys (§4.4.1). The
   projection serializes that way itself, with every value checked against the profile first:
   no `null`, integers from 0 to 2^53 − 1, printable ASCII keys. S2.11's `src/lib/chain/jcs.ts`
   replaces it.

## Consequences

- An HTML comment or raw HTML that the site would render, or a note hidden in an unused
  definition, fails the projection. Code, math and footnotes don't.
- Every document the projection writes projects again to the same bytes. The property tests
  check this for posts, work entries (named and redacted), log entries and site files.
- Three packages already in the tree become direct dependencies. G-DEPS checks their licenses.
- Until the R-CNT-01 `spec-change`, the whitepaper's work schema and the projection differ on
  `org` for redacted entries. The projection follows the idempotence §4.4.5 requires.
