# ADR-0080: The signer and its durable history

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.4.9 (R-PUB-02, R-PUB-03)
- Supersedes: nothing; it details ADR-0068 and ADR-0069.

## Context

ADR-0068 put the key in its own macOS account, and ADR-0069 made authorization, acceptance and deployment
separate states, with voiding before acceptance and fail-closed recovery. The signer is the one program that
holds the key, so it must be small, must never trust the candidate's claims about the chain, and must never
sign twice for one height by accident, even after a crash.

## Decision

1. **`vpw-sign`** is TypeScript with `@noble/*` only, with its own lockfile and Node, installed from a pinned
   commit of `signer/` (owner-controlled). It never parses content: it checks bytes and paths only.
2. **Authorization:** the steps of §4.4.9. Regular files only, a size cap, byte checks, and the path grammar.
   Height, `prev` and `time` come from its own history and clock. It shows a summary and a `diff -u` with
   invisible characters made visible. The owner types the height to approve.
3. **History:** `history.log`, append-only, one `JCS` line per entry, `{height, H, status, t, record?}`.
   Each append is fsynced, file and directory, before any output. A partial last line is discarded.
   Invariants S1 to S5 hold: one pending authorization at most; the next height only after acceptance; the
   stored record emitted again on retry; void only before acceptance, erasing the bytes and keeping (h, H);
   never voiding an accepted entry.
4. **Recovery** is fail-closed: the public tip, checked on another device; any surviving pending record,
   completed or voided; otherwise a typed attestation, recorded durably.

## Consequences

- No database and no consensus. The only private state is the pending authorization (copied to the owner's
  journal) and the hashes of voided entries.
- Tests cover symlinks, oversized files, escape and bidirectional injection, every invariant, a crash between
  the append and the output, a truncated line, and each recovery path.
