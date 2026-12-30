# ADR-0147: The assembly, and what may differ from the rehearsal

- Status: Proposed in the S5.3 PR (`m5/s5.3-assemble`). Accepted when the owner merges it.
- Date: 2026-12-30
- Requirements: R-PUB-01, R-PUB-03
- Whitepaper: 0.21.3, §4.6.2, §4.6.3; no change to it
- Builds on: ADR-0144 (the journal), ADR-0145 (the rehearsal), ADR-0146 (the reference verifier)

## Context

Stage 4 builds again with the signed record. The result must be "byte-identical to the rehearsal outside
the block's own slots", and both verifiers must accept it. The spec doesn't list the slots, or say how the
record reaches the command.

## Decision

1. **The command is `pnpm vpw assemble <store> --ledger <repository> --record <file>`.** It is separate from
   `publish` because the owner signs in another account in between.
2. **The slots were found by building one site with the placeholder and with a signed record.** Three
   files of 55 differed:
   - `/chain/<h>.json` and `/chain.json` must hold exactly the records;
   - in `/chain/`, only that block's list item may change, and in it only its hash, its short hash, its time
     and its fingerprint's drawing. The hash and the time must be the record's own.

   Any other difference stops the publication and names the file.
3. **A record is checked before it is kept:** its signature, work and link, and that it names the
   candidate's content and code. Once kept, the stage is `authorized`, and another record for that height is
   refused. The same one can be used again after a crash.
4. **A verifier that can't run has accepted nothing.** The Python verifier needs its environment installed
   once in the code's folder (`tools/reference-verifier/README.md`).
5. **`state.json` keeps the tree hash:** SHA-256 over each file's path and hash, in order. The deployment
   checks it (S5.5).

## Consequences

- A page that shows the newest block's hash or time somewhere new stops the next assembly until it is
  added here. That is intended.
- CI can't run the successful path until S5.12c installs the Python verifier there. The scenario covers
  the refusal, which also shows that the slots are allowed.
- Voiding a record, and resuming through one command, are S5.6's.
