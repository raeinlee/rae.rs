# ADR-0097: Post bodies are laid out left to right

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-11
- Slice: S1.11 (`m1/s1.11-content-validation`), QA F5 (`docs/qa/M1.md`)
- Follows: ADR-0040 decision 5 (titles carry `dir="auto"`).

## Context

The M1 QA run (F5, case D4) found that the mock `lang: ar` post's title reads right to left, as
`dir="auto"` makes it (ADR-0040), but its body is laid out left to right in all three engines,
so an Arabic sentence ends with its full stop on the wrong side. The body carries the post's
`lang` but no `dir`. R-NFR-04 asks for usable, readable text; the spec says nothing about text
direction.

## Decision

1. **Post bodies are left to right only.** The owner writes only in left-to-right languages
   (owner, 2026-12-10), so no real post needs a right-to-left body. The body keeps its `lang` and
   gets no `dir`. No code, page or visual baseline changes.
2. **Titles keep `dir="auto"`** (ADR-0040): a title quoting a right-to-left name or phrase still
   lays out correctly, in lists and on its page.
3. **The right-to-left mock content stays.** The QA procedure's adversarial cases (§6.6 step 2,
   right-to-left text) and `features/content/redaction.feature` (a right-to-left redacted name)
   use it, and it keeps exercising titles, lists and redaction in that direction.
4. The QA scenario "A right-to-left post reads right to left" (`docs/qa/M1.md`, D4) is not added.

## Consequences

- A right-to-left post's body would be laid out left to right. If the owner ever writes one, a
  slice adds `dir` from the post's language, a scenario, and new baselines for the right-to-left
  mock post (`snapshot-update`).
- The mock right-to-left post's body shows the known left-to-right layout on previews; it is not
  a regression.
