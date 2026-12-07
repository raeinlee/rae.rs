# ADR-0072: The editorial store, eligibility by location, and backups

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §2.3, §2.5, §3.1 (R-CNT-01, R-CNT-04), §3.6 (R-PUB-05)
- Supersedes:
  - ADR-0032 §5's `draft` flag (the `draft` field and its default);
  - ADR-0067 (served draft scenarios need a draft among the posts), whose concern disappears
    once drafts are a location production never reads;
  - ADR-0033 §3 and §4 in part: the mock fallback moves out of the content loader (ADR-0073).

## Context

Real content and drafts are private until the owner publishes them. Until now, a post was
published unless it said `draft: true`: eligibility was an opt-out field, and the build filtered
drafts out after reading them. A missing or mistyped field, or a page that forgot the filter,
published a draft. The site copy, `src/content/site.yml`, lived in the public engineering
repository.

## Decision

1. **The editorial store** is `~/vpw/` in the Owner account (mode `700`, ADR-0068):
   - `content/`: the owner's documents;
   - `release.json`: the adopted code version (ADR-0070);
   - `journal/` and `outbox/`: publication state and the public files waiting to be accepted;
   - `workspace/<sha>/`: clean extracts of code, with their caches;
   - `secrets/`: the deploy token and the ledger repository's deploy key.

   Real content never enters the engineering repository. The owner moves `src/content/site.yml`
   out of it; its earlier commits stay in the public history.
2. **The publishable tree is explicit and fail-closed.** A content root holds:
   - the publishable tree, an allowlist of exactly `site.yml`, `posts/<id>.md`, `work/<id>.md`
     and `log/<id>.yml`;
   - `drafts/`, with the same layout.

   A document is publishable **if and only if** it sits at an allowlisted path outside `drafts/`.
   Production reads only allowlisted paths, never opens `drafts/`, and fails on any other path.
   Publishing a new document is a move from `drafts/` into the tree; editing a published
   document is plain editing.
3. **The `draft` field is removed** from every schema, and a `draft` key fails the build. The
   render-time draft filter goes with it. An id used both in the tree and in `drafts/` fails.
4. **Mock content follows the same layout:** `src/content/_mock/` is the mock publishable tree,
   and mock drafts live under `src/content/_mock/drafts/`.
5. **Backups:**
   - the content and the journal: two encrypted destinations, one off site, with a restore test
     every quarter; the tool is the owner's choice;
   - the signing seed: offline only, written from the Signer account (paper, or an encrypted USB
     drive), kept apart from the other backups, never in Time Machine or a cloud service.

## Consequences

- R-CNT-04 keeps its meaning, "a draft is never published"; where drafts live is R-PUB-05.
- Until the slice that removes the `draft` field lands, the code and
  `features/content/drafts.feature` still use the field. That slice changes both together.
- The publishable tree's byte rules (projection v1) are specified in the next minor version of
  the whitepaper (§4.4).
