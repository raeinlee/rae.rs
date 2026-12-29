# ADR-0140: The verification section of a post

- Status: Proposed in the S4.6 and S4.7 PR (`m4/s4.6-verification-section`). Accepted when the owner merges it.
- Date: 2026-12-29
- Requirements: R-CNT-03, R-CRY-02, R-CRY-03, R-CRY-09, R-CRY-11
- Whitepaper: 0.21.3, §3.1, §3.2, §4.4.3, §5.5; no change to it
- Builds on: ADR-0135 (the TEST chain in the build), ADR-0139 (the chain page)

## Context

R-CNT-03 lists what the section shows. It leaves open what a build without a chain shows, whether the
section labels a TEST chain, and what a reader needs beside the proof's hashes to check them.

## Decision

1. **A build without a chain shows what is already true:** the content hash, the document and the command.
   The block, the root and the proof are left out. Until M5 that is every production and private build
   (ADR-0135).
2. **A draft has no section.** It isn't published, so no block commits to it and the command would find
   nothing. It keeps its draft marker.
3. **On a TEST chain, the chain page's label stands right under the section's heading,** before any hash.
4. **The proof says which leaf it is for and how many there are.** §4.4.3 can't check a proof without both.
   They change only when the proof can.
5. **Every hash is whole,** because each is there to be compared (as on `/chain/`, ADR-0139).
6. **The command names the site's one address** (`SITE_ADDRESS`), as canonical links do. On a preview of a
   branch it therefore asks the published site, not the preview.
7. **The build stops when the manifest doesn't list the post's document with the hash of its bytes.**
8. **The link to the block is worded by `chain.block`,** so it reads as the heading it leads to.

## Consequences

- The owner's `site.yml` needs the eight strings of `posts.verification` before its next build, in production
  or in the private preview.
- When M5 gives production and private builds the ledger's records, `loadPostProof` must return them, and
  take the TEST label from the chain (S5.2), as `loadLedger` must.
