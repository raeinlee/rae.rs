# ADR-0065: How redacted names are matched, and the build's own redaction check

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-06
- Slice: S1.6 (`m1/s1.6-redaction`)
- Follows: ADR-0011 (G-REDACT), ADR-0043 (work fields), ADR-0063 (work descriptions).

## Context

R-CNT-08 says a redacted organisation's name must not appear anywhere in the build output.
G-REDACT (ADR-0011) already searches every file in `dist/`, and the pages and metadata already
show only the descriptor (S1.3b, S1.4b). Three things were still open:

1. When the owner writes a redacted name into the entry's own title, outcomes, links, stack or
   body, or into its file name (which becomes its address), the site publishes it and only
   G-REDACT fails. The gate names the work entry's file and the file in `dist/`, but not the
   field, so the owner has to search for it.
2. The spec doesn't say how a name "matches": letter case, encodings, separators, and names that
   are common words.
3. The mock content's redacted names were plain Latin text.

## Decision

### 1. The matching rule

A redacted name matches a text when, after both are normalized, the text contains the name. The
normalization is G-REDACT's (ADR-0011 §4): JSON and JavaScript escapes, HTML character references
(twice) and percent-encoding decoded, then NFKC, lower case, and every run of white space,
zero-width spaces, hyphens, underscores and plus signs made one space.

It is a substring match, not a whole-word match, on purpose: it is what the locked gate does, and
the build's check must accept only what the gate accepts. It catches a name in any letter case,
as a slug, broken across lines, escaped in HTML, JSON or a URL, and in CJK, right-to-left and
emoji text, which have no letter case and no spaces to anchor a whole-word rule.

### 2. The build checks the entry's own fields

The work pages' `getStaticPaths` runs `checkRedaction` on every work entry. For a redacted entry
(an entry with no `orgVisibility` is redacted, D-10, as the schema already defaults), it looks
for the name in the fields a visitor or crawler can read: the address (the file name), `title`,
`role`, `orgDescriptor`, `stack`, `outcomes`, `links` (labels and addresses) and the body. If any
contains it, the build stops. The error lists each file with its fields on one line and never
prints the name, as G-REDACT never does: build logs are read in CI.

The build's normalization is a copy of the gate's without the JavaScript escapes, which
owner-written Markdown and YAML don't use. A property test checks that the two agree on text made
of Latin, CJK, Arabic, Hebrew and emoji characters, separators, character references and
percent-encoding. Anything else (a name in a post, in another entry, or in site copy) is still
caught by G-REDACT, which names the work entry and the file in `dist/`.

### 3. The scenarios look for names independently

`features/content/redaction.feature`'s steps never call the site's redaction code or the gate.
They read every file in `dist/` for the name in plain text and as a slug in any letter case, and
written with HTML character references, percent-encoding and JSON `\uXXXX` escapes; and they open
every page in a browser and read its text, every attribute value (decoded too), its head and its
JSON-LD, as a reader or crawler gets them. So the scenarios, the build check and G-REDACT are
three separate looks at the same rule.

### 4. The mock names

The two redacted mock entries now have the hard names: `orbital-cartography-guild` a CJK, Latin
and emoji name, `tide-table-compiler` an Arabic name and no `orgVisibility` (D-10). Their names
are never shown, so no page looks different and no G-VIS baseline changes. A scenario checks that
the mock entries keep these cases.

### 5. Names that are common words: not covered

A redacted name that is a common English word or part of the site's own copy, such as "Meta" or
"Block", cannot be checked by a text search. All 17 pages have `<meta>` tags, and the posts, the
feed and the home page already say "block" (the mock posts today, the block explorer from M2), so
G-REDACT reports a leak in those files. A whole-word rule wouldn't help (`<meta` and "block" are
whole words there), and a rule
that skips markup would also skip the attributes and head tags a crawler reads. No mock entry has
such a name: it would fail the locked gate on every build.

Changing that is a `gate-change`, so this slice leaves the gate as it is and lists the options
for the owner in the PR. Until then, the owner writes such an organisation's `org` as its full,
distinctive name (for example its legal name), which the site's markup and copy don't contain.

## Consequences

- An owner's entry that repeats its redacted name in its own fields or file name fails the build
  with the file and fields, before any gate runs.
- A redacted name that is a common word, or that is contained in another entry's or the site's
  text, fails G-REDACT. That is a false alarm only when the word really means something else
  there, and it never lets a name through.
- If G-REDACT's normalization changes, the property test fails until the build's copy matches.
