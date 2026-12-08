# ADR-0079: Projection v1 and the publishable tree: whole documents, rejected edge whitespace

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.4.3, §4.4.5, D-28
- Supersedes: whitepaper 0.9.0 §4.4.1 (canonical post bytes v1: a header object and a body, sorted tags,
  `date` excluded), and the note in 0.10.0 §4.4 that deferred it.

## Context

The site commits to published documents, not to rendered HTML (R-CRY-01). The owner writes YAML front matter
and Markdown, and the build must read exactly the bytes that are committed. ADR-0072 made eligibility a
matter of location: the publishable tree is published, and `drafts/` never is.

A trial checked that JSON front matter, written as `"---\n" + JCS(fields) + "\n---\n\n" + body`, passes
through Astro's content loader unchanged:
- 40,000 generated cases round-tripped;
- so did every Unicode scalar value inside a value;
- rewriting all the mock content into that form changed no byte of the built site.

The trial also found that Astro trims a body before rendering it, and the schemas trim text fields. A post
whose body opens with an indented code block is committed as code and rendered as a paragraph. A title
with a trailing space is committed with it and shown without it.

## Decision

1. **Documents** are whole files: `site.json`, `posts/<id>.md`, `work/<id>.md` and `log/<id>.json`.
   - A Markdown document is `"---\n" + JCS(fields) + "\n---\n"`, followed by `"\n" + body` when the body
     isn't empty.
   - A data document is `JCS` of the validated object.
   - The leaf binds the content hash to the path.
2. **The projection** is pure, deterministic and idempotent. It reads only allowlisted paths in production
   and never opens `drafts/`. It fails on:
   - an unknown path or a bad id;
   - an id in both the tree and `drafts/`;
   - a `draft` key or `mock: true`;
   - invalid UTF-8, or a control character other than LF (and TAB in a body), U+FFFE or U+FFFF;
   - an HTML comment, raw HTML, or an unused link reference definition outside code.

   It removes a leading BOM, turns CRLF and CR into LF, and normalizes to NFC. It fills in defaults, omits
   `mock`, and omits `org` when the entry is redacted. Dates are bare `YYYY-MM-DD`. Tags keep the owner's
   order, without duplicates.
3. **Edge whitespace is rejected, not trimmed** (D-28), wherever trimming could change what the owner meant or
   what the Markdown means:
   - a field value of a post, work entry or log entry that begins or ends with whitespace (the set
     ECMAScript's `trim` removes);
   - a body whose first or last character, after blank lines at its edges are removed, is whitespace.

   Removing those blank lines changes no meaning. Every other whitespace is kept byte for byte. The rule
   makes the committed bytes and the rendered page agree, with no silent edit.
4. **Raw HTML:** protocol v1's allowlist is empty. Adding an element later only accepts sources that used to
   fail, so it is a patch version of the whitepaper, with an ADR.

## Consequences

- The owner sees a precise error, rather than a silent change, for edge whitespace, raw HTML and comments.
- `date` is committed, and tag order matters: reordering tags is a new state.
- The work schema's `order` must be at least 0, to stay within the JSON profile. The schema change comes with
  the M2 slices.
- The Python reference verifier needs no projection. It hashes the bytes it is given.
