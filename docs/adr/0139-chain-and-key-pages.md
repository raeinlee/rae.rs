# ADR-0139: The chain page, the key page and the fingerprint

- Status: Proposed in the S4.4 and S4.5 PR (`m4/s4.5-chain-pages`). Accepted when the owner merges it.
- Date: 2026-12-28
- Requirements: R-CNT-02, R-CRY-03, R-CRY-05, R-CRY-10
- Whitepaper: 0.21.3, §3.1, §3.2, §4.4.4, §4.4.6, §5.5, §6.1; no change to it
- Builds on: ADR-0135 (the TEST chain in the build)

## Context

The spec says what `/chain/` and `/key/` show. It leaves open what a build without a chain does, what the
key's "fingerprint" is, and how a page knows that a chain is a TEST chain.

## Decision

1. **A build without a chain has neither page.** Until the ledger exists (M5), that is every production and
   private build (ADR-0135). Both addresses answer 404 there, as `/chain.json` does, and the sitemap leaves
   them out. An empty chain page would claim something that isn't true yet.
2. **The key's fingerprint is the SHA-256 of its 32 bytes,** in hex. It isn't a drawing: R-CRY-10 keeps
   those for block hashes, on `/chain*` only.
3. **A preview build's chain is a TEST chain, always.** The build mode decides, not the key or the message,
   so no content can hide the label. It stands under the heading of both pages, before any hash.
4. **`/chain/` shows hashes whole.** They are there to be compared, and they wrap on a phone. §5.5's short
   form is for places where a hash is only a reference.
5. **Everything a block adds to the page is in its `data-block-h` slot,** and nothing outside depends on the
   tip, so assembly can compare the rest byte for byte (§6.1). Its anchor is
   `/chain/#block-<height>`. R-CNT-03 writes `/chain/#h`, but G-HTML refuses an `id` that starts with a
   digit, and gates win. Posts link to this form (S4.6).
6. **Genesis comes last, with a line that says it commits to no content.** Its key links to `/key/`.

## Consequences

- The owner's `site.yml` needs the `chain` and `key` groups, `meta.chainDescription` and
  `meta.keyDescription` before its next build, in production or in the private preview.
- When M5 gives production and private builds the ledger's records, `loadLedger` must return them, and
  decide the TEST label for a rehearsal under a TEST key (S5.2).
- Timestamp statuses and links to each block's commit come with S5.16.
- No page links to `/chain/` until posts do (S4.6). R-CNT-02 lists no navigation entry for it.
