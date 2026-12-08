# ADR-0082: The Python reference verifier uses hashlib and PyNaCl

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.1, §4.4.1, §4.4.2 (R-CRY-18)
- Supersedes: nothing.

## Context

R-CRY-18 asks for a second implementation, written from the whitepaper alone, using established libraries
pinned with hashes. Two Ed25519 libraries were compared with strict `@noble/curves`:
- **PyNaCl** (libsodium) agreed on all 210 Wycheproof vectors. It rejects small-order keys itself, and it
  exposes `crypto_core_ed25519_is_valid_point`, which is exactly protocol v1's point predicate. On every
  key tested, it agreed with `@noble`'s checks.
- **`cryptography`** (OpenSSL) accepts small-order keys and exposes no point validation. The predicate
  would need curve arithmetic written by hand.

## Decision

The reference verifier and fixture generator under `tools/reference-verifier/` use Python 3.13 or later,
`hashlib` and `json` from the standard library, and PyNaCl (1.6.x at the time of writing), with every
package pinned by hash for every platform CI runs on. It is written by an agent that has never seen the
TypeScript implementation.

## Consequences

- Both implementations check the point predicate with a library function, so neither does curve arithmetic
  by hand.
- Python's defaults must be overridden to parse strictly: `object_pairs_hook` for duplicate keys, and
  `parse_float` and `parse_constant` to refuse floats, NaN and Infinity. Lines are split on LF only, never
  with `splitlines()`.
- An upgrade of PyNaCl is a dependency change: it needs its hashes, and G-KAT must stay green.
