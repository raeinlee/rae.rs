# ADR-0144: How a publication resolves, prepares and records its candidate

- Status: Proposed in the S5.1 PR (`m5/s5.1-resolve-prepare`). Accepted when the owner merges it.
- Date: 2026-12-30
- Requirements: R-PUB-01, R-PUB-05
- Whitepaper: 0.21.3, §2.5, §4.6.2, §4.6.3; no change to it
- Builds on: ADR-0069 (lifecycle), ADR-0070 (adoption), ADR-0108 (preparation)

## Context

§4.6.2 says what stage 1 of `vpw publish` does. It leaves open how the command is called, how the
ledger is read, and what the journal holds.

## Decision

1. **The command is `pnpm vpw publish <store> --ledger <repository>`.** Neither address is written in
   the code, so tests and rehearsals use the same command on a fictional store and a local ledger.
2. **The ledger is read from a fresh, temporary clone** and verified before it is used, against
   `chain.pin.json` once the owner has added it. `blocks/` may hold only `0.json`, `1.json` and so on,
   with no gap.
3. **Resolving comes first and never opens the content.** It is the only half that needs the network,
   so S5.2 can deny the network to everything after it.
4. **A candidate waits in `journal/<height>/`:** the copied sources, the documents, and `state.json`
   (`v`, `stage`, `height`, `prev`, `code`, `root`). It is written beside its place and then renamed, so a
   crash leaves no half-written candidate. The rehearsal and the assembly will build from this copy, so
   an edit made meanwhile can't slip in.
5. **Preparing again replaces a candidate that was only prepared.** One at any other stage may have a
   signature, so the command refuses to touch it. S5.6 adds resuming and voiding.
6. **Until the later stages exist, a prepared candidate ends with exit status 1** and says that nothing
   was published. Only the no-op succeeds.

## Consequences

- The build and the publication share one step that writes documents and looks for redacted names
  (`writeDocuments`), so they refuse the same content.
- The journal holds unpublished text from the publishable tree. It stays in the store, in a folder only
  the owner can open (mode `700`), and never holds a draft.
- The lock on the store (§4.7) is not here yet. It must land before a stage that signs or pushes.
