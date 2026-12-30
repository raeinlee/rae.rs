# ADR-0135: The fixture chain in the build, and what is served before the ledger exists

- Status: Proposed in the S4.1 and S4.2 PR (`m4/s4.1-fixture-chain`). Accepted when the owner merges it.
- Date: 2026-12-26
- Requirements: R-CRY-03, R-CRY-09, R-CRY-17, R-CNT-02, R-NFR-06
- Whitepaper: 0.21.2, §4.3, §4.4.2, §4.4.6, §4.4.8, §4.6.1, §4.6.5; no change to it
- Amended by: ADR-0141 (decision 3: one rule for each document, not one for every `.md` address)
- Builds on: ADR-0109 (the content step), ADR-0071 (two Workers), ADR-0103 (the TEST key)

## Context

Every `preview` build carries a TEST chain: a genesis, and block 1 over the mock documents, mined and
signed while the site is built (§4.3). The spec leaves three things open, and later M4 slices depend on
them.

## Decision

1. **Block 1's commit and time come from git, or are fixed.** `code` is the commit checked out, and
   `time` is when it was committed.
   - A build in a copy without a `.git` of its own (G-REPRO, G-MOCK, G-REDACT, the scenarios that build)
     has no commit to name. There, `code` is 40 zeros, which no commit has, and `time` is genesis's.
   - Cloudflare clones the repository, so its builds take the first path. Its `WORKERS_CI_COMMIT_SHA`
     isn't used: it gives no time.
   - A repository whose commit can't be read stops the build: it never falls back in silence.
   - The clock is never read. Two builds of one commit are identical when both have the history or neither
     has. A build with it and one without differ in `/chain.json` and `/chain/1.json` only.
   - `code` names the commit even when the working tree has other changes. It is a TEST chain.
   - The TEST genesis is `tests/fixtures/chain/preview.json`: a message and a time earlier than any
     commit, because time never decreases along a chain (§4.4.7). It isn't the genesis of the protocol
     fixtures, whose time is in 2027.
2. **Before the ledger exists (M5), `production` and `private` builds serve their documents and nothing
   of a chain:** no `/manifest.json`, no `/chain.json`, no `/chain/<h>.json`. Those addresses answer 404.
   A manifest names a tip, and there is none. These builds never open the TEST key's file. They still
   succeed, so today's checks on them keep their meaning, and G-REDACT and G-MOCK now search the documents
   too. M5 gives both modes the ledger's records, and refuses to deploy a chain at height 0.
3. **`.md` is served as text by one rule in `public/_headers`:** `/*.md` sets
   `Content-Type: text/plain; charset=utf-8`. Cloudflare documents that a rule overrides its default. The
   tests' server is `wrangler dev`, which reads the same file, so no configuration differs. Only published
   documents end in `.md`. The private preview has a server of its own, whose list of types gains `md`.
4. **Where it lives.** `src/lib/content/chain.ts` writes `src/generated/chain/` after the content step, in
   builds and the dev server, so that later pages can read it. `astro check` skips it, because it needs no
   chain. After Astro, the documents and the chain's files are copied into `dist/` byte for byte.
5. **`mine` serializes the header once** and hashes what comes before the nonce once. It gives the same
   blocks, 50% faster. The known answers of §4.4.11 and the protocol fixtures hold it to them.
6. **`wrangler.production.jsonc`** is for `rae-rs`: the same assets as `wrangler.jsonc`, preview URLs off,
   and `workers_dev` on until the site has a domain. `wrangler.jsonc` keeps its name and settings until the
   cutover (S7.2). Nothing deploys with the new file before M5.

## Consequences

- **The build takes longer by chance.** Mining takes 65,536 tries on average, and any commit can need
  several times that. Every build with the
  history pays the same for one commit. A copy without it pays the same until the mock content changes.
  The PR reports the measurements.
- `ots.status` is `"none"` for every block, and `asOf` is the tip's time: a preview has no evidence snapshot.
