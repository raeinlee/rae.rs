# ADR-0081: Timestamps in the ledger repository's CI

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.4.8, §4.4.10 (R-CRY-14)
- Supersedes: the OpenTimestamps flow of whitepaper 0.9.0, which stamped from the engineering repository.

## Context

OpenTimestamps proves that a file existed before a Bitcoin block. Calendars can be slow or unavailable,
and proofs are pending for hours. Builds must stay deterministic, and visitors' browsers must contact no
third party.

## Decision

1. Only the ledger repository's CI stamps: on each push, after verifying the chain with both verifiers, checking
   that the push only appends, and re-checking that `code` is eligible. It stamps the record file, which
   covers the header and the signature.
2. A scheduled job upgrades pending proofs. A proof counts as anchored only when its attestation matches block
   headers from at least 2 independent sources.
3. The site shows each status as of the evidence snapshot taken at the publication. It shows "anchored" only
   after the publication gate has checked the proof offline against the headers saved then. `/chain.json`
   carries the statuses and `asOf`; no signature covers them.
4. The client and its version are fixed by a later ADR, before M5, after a trial in a disposable repository.

## Consequences

- "Pending" is a normal state. It never blocks a build or a publication.
- Statuses can be up to one publication old. The page says as of when.
- A timestamp is evidence of existence. It plays no part in a record's validity.
