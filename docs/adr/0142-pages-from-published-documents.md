# ADR-0142: Pages are built from the published documents

- Status: Proposed in the S4.13 PR (`m4/s4.13-pages-from-documents`). Accepted when the owner merges it.
- Date: 2026-12-31
- Requirements: R-CRY-01, R-CNT-08, R-CNT-10
- Whitepaper: 0.21.3, §3.2, §4.3, §4.4.5; no change to it
- Amends: ADR-0109, decision 3 (Astro reads the prepared root), ADR-0065 and ADR-0096 (where the build's
  redaction checks run)

## Context

§4.3 says Astro reads only the projection's output. ADR-0109 left that to a later slice, and M4's QA found
the result: a title written with decomposed accents was published in one form and shown in another
(`docs/qa/M4.md`, F2). Two things stood in the way. The redaction checks need a redacted entry's `org`, which
its document never holds, and G-VIS compared screenshots. G-VIS is gone (ADR-0129).

## Decision

1. **Astro and the site copy read `src/generated/documents/`:** posts, work entries, the log and
   `site.json`. The prepared sources stay beside them for what a document doesn't say: which items are
   drafts or mock, and where a line is in the owner's file.
2. **The redaction checks run in the content step,** after the projection and before Astro. Each name comes
   from the entry's source, and is looked for in every document the build is about to publish. The matching
   and the messages are ADR-0065's and ADR-0096's.
3. **A redacted work entry whose source has no `org` still stops the build.** The projection accepts one, so
   that it can read its own output (ADR-0107), but the build could not look for a name it doesn't have.
4. **A published work entry has an `org` exactly when it is named,** and the build stops on any other. So no
   page is ever given a redacted name.
5. **Errors name the owner's file and line,** as before, not the document's.

## Consequences

- What a page shows is what its hash covers. A page can't show a change the projection didn't make.
- In the mock site only the decomposed title changed, on the pages, the feed and the image that show it. One data attribute of
  `/verify/` lists the same words in another order, because published JSON is sorted.
- `production` still refuses a mock `site.yml` twice: in preparation, and when a page reads the copy.
- The step that keeps dates as written (ADR-0096) changes nothing now, since documents hold dates as text.
  It stays as a safeguard.
