---
paths:
  - "src/lib/crypto/**"
  - "src/lib/chain/**"
  - "src/lib/snapshot/**"
  - "signer/**"
  - "tools/reference-verifier/**"
---

# Cryptography, chain and snapshot code

The byte formats are the spec: protocol v1 in whitepaper §4.4. This file only says how to work on
code that implements them. Where it and the whitepaper differ, the whitepaper wins. Never restate
or guess a format here or in code comments: read §4.4. Until a version of the whitepaper states
protocol v1 there, no code implements any block, record or tree format, old or new.

## Rules

- Production cryptography (site, publication tool, signer) comes only from `@noble/*`
  (`@noble/hashes`, `@noble/curves`). Never hand-roll a hash, signature or curve (P9). Hand-written
  math is allowed only for the educational toy curve (§3.3), and it is tested like cryptography.
- The Python reference verifier under `tools/reference-verifier/` is written from the whitepaper's
  protocol text alone, never from this repository's TypeScript. It uses only established libraries
  (`hashlib`, and the Ed25519 library the whitepaper names), pinned with hashes.
- Any change to a format bumps its version and needs an ADR and a whitepaper change.
- Same input, same bytes: no `Math.random()`, clock, locale or environment in anything hashed or
  rendered (P6, R-NFR-08; G-GOLD and G-REPRO catch it).
- Hex is lowercase. Hashes are SHA-256.
- Write the failing test first. Known-answer vectors go in `tests/kat/`, property tests in
  `tests/property/`, golden outputs in `tests/golden/`. Code here is tested like cryptography:
  mutation score at least 90 (G-MUT).

## Keys, records and the ledger

- The ledger lives in its own repository, which only the owner pushes to. This repository holds no
  ledger, and you never create a production record, a genesis, the pin (`chain.pin.json`) or an
  adoption (whitepaper §2.4, §4.6).
- The only key you create is the clearly labelled TEST key under `tests/fixtures/chain/`, with
  fixture chains built from it. Never touch signing material or the Signer account.
- `signer/` and `ops/ledger-repo/` are owner-controlled: once on `master`, they change only through
  a `gate-change` PR.
