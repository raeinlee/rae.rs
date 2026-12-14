# ADR-0110: G-MOCK, G-REDACT and G-FIT on the single content root

- Status: Proposed in the S2.8 PR (`gate-change/single-root-gates`). Accepted when the owner merges it.
- Date: 2026-12-14
- Change: none to the whitepaper
- Whitepaper: 0.17.0, §2.3, §4.6.1, §6.1, §6.4, R-CNT-08, R-CNT-10, R-PUB-05
- Builds on: ADR-0011 (G-REDACT), ADR-0066 (G-VIS's mock build, G-FIT), ADR-0077 (G-MOCK on the
  sample site), ADR-0109 (one content root per build)

## Context

S2.7 gave every build one content root, filled by preparation: production reads the content
folder `CONTENT_ROOT` names, preview reads only `src/content/_mock/` (ADR-0109). Three gates were
written for the old layout, in which the loader chose between real and mock folders. The plan
also records an assumption for this slice: these gates change right after S2.7, not before it,
because before S2.7 the changed gates would be red and a `gate-change` PR can't carry the code;
S2.7 keeps the interface they call, so both PRs stay green.

## Decision

1. **G-VIS's and G-FIT's mock build is a plain preview build** of a clean copy
   (`SITE_ENV=preview`, no `CONTENT_ROOT`). A preview build reads only the mock tree, so the
   folder of copied mock content the gate used to set up is no longer needed.
2. **G-MOCK checks that its production build went through preparation.** After the build, the
   copy's content root (`src/generated/content/`) must hold exactly the sample site's files
   outside `drafts/`, byte for byte. A missing root, an extra file, a missing file or other bytes
   each fail the gate, naming the file. The gate no longer relies only on the build's own refusals
   to know what the build read. Its other checks are unchanged.
3. **G-REDACT reads names from the mock tree and the sample site,** `drafts/` included, and no
   longer from `src/content/work/`, which the repository never holds (G-BOUNDARY).
4. **G-REDACT checks every build the gauntlet makes.** The gauntlet builds two kinds of site: a
   preview of the mock tree (the repository's `dist/`, which G-VIS, G-FIT and G-REPRO rebuild
   alike in their copies, and G-REPRO proves byte-identical) and a production build of the sample
   site (G-MOCK's). G-REDACT searches the repository's `dist/`, and makes its own production build
   of the sample site in a clean copy, which it searches and then removes. A leak in that build is
   named with `(production build of tests/fixtures/sample-site)`. This closes QA M1 F4's gate part:
   the names searched now include the sample site's, and the build searched is the one made from
   them.
5. **A new self-test patch,** `G-REDACT--sample-production-page-names-redacted-org.patch`, adds a
   page that lists the sample site's organisations in production builds only. The repository's
   preview `dist/` stays clean, so only the new reach catches it. The sample site gained its
   redacted entry in S2.7 (`sample-harbour-survey.md`), since a `gate-change` PR can't carry
   `tests/`. No existing patch's target moved, so none changes.

## Consequences

- G-REDACT takes one more build (a few seconds), as G-MOCK does.
- G-MOCK fails if a future build reads content from anywhere but its prepared root.
- In S5.4 the `publish` profile's G-REDACT reads the store's names (§6.1); this ADR covers only
  the engineering gauntlet.
