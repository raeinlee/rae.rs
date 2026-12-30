# ADR-0145: The rehearsal, its placeholder block, and builds with the ledger's records

- Status: Proposed in the S5.2 PR (`m5/s5.2-rehearse`). Accepted when the owner merges it.
- Date: 2026-12-30
- Requirements: R-PUB-01, R-CRY-03
- Whitepaper: 0.21.3, §2.5, §4.3, §4.6.2, §4.7; no change to it
- Amends: ADR-0135 (decision 2: a production build may now have a chain)
- Builds on: ADR-0113 (the private build), ADR-0144 (the candidate and the journal)

## Context

Stage 2 builds the candidate "with the current ledger plus a placeholder block of the same shape",
without network access (§4.6.2). The spec leaves open how a build receives the ledger's records, what
the placeholder holds, and how the network is denied.

## Decision

1. **`LEDGER_ROOT` names a folder with the records,** `0.json` to the tip. Only a production build reads
   it. The build stops if there is no block 1 yet, or if the tip commits to other documents than the ones
   being built. Without the variable, a production build has no chain, as before.
2. **The TEST label follows the key.** Any chain under the public TEST key is labelled a TEST chain,
   whatever mode built it, so a rehearsal on a test chain can't look real.
3. **The placeholder has the next block's real height, `prev`, root and `code`.** Its time is the tip's,
   and its nonce and signature are zeros. No verifier accepts it. Fixed values make two rehearsals of one
   candidate identical.
4. **Preparing and building each run in a process that Node denies the network,** as the private build
   does. Preparing may write only in the journal. The steps that use the network never open the content.
   ADR-0113's limit holds here too: Node's denial covers JavaScript, not a native add-on.
5. **The rehearsed site is kept** in `journal/<height>/rehearsal/`, for the assembly to compare with (S5.3).
6. **The TEST signer is a test fixture** (`tests/fixtures/publication.ts`). No command can reach it.

## Consequences

- `chain.json`'s `asOf` is the tip's time until timestamps exist (S5.16).
- The publication gate (S5.4) must expect a tip that doesn't verify when it runs on a rehearsal.
- Private previews still show no chain. S5.7 decides whether they should.
