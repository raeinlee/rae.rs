# ADR-0117: Ed25519 edge cases are fixed vectors, and what the ZIP-215 patch models

- Status: Proposed in the S2.12 PR (`m2/s2.12-signatures`). Accepted when the owner merges it.
- Date: 2026-12-22
- Change: none to the whitepaper
- Whitepaper: 0.19.0, §4.4.2, §6.1 (G-KAT), §6.4, D-27
- Builds on: ADR-0078 (protocol v1), ADR-0082 (the reference verifier)

## Context

§6.4 asks for a self-test patch that verifies Ed25519 with ZIP-215, the default of
`@noble/curves`, and G-KAT must catch it. ZIP-215 differs from the strict mode in two ways: it
accepts non-canonical encodings, and it accepts small-order keys. §4.4.2's point predicate runs
first and rejects both.

A non-canonical encoding either has a y-coordinate from p to p + 18, or sets the sign bit where
x is 0. All of them were decoded: apart from the identity, which is of small order, none is
torsion-free. So once the predicate has passed on the key and on R, no input exists for which
ZIP-215 and the strict mode answer differently. A patch that only drops `{ zip215: false }`
would change no verdict, and no vector could catch it.

Wycheproof has no case with a small-order component in R, and it leaves small-order and
mixed-order keys to each verifier ("acceptable", 29 of 210).

## Decision

1. **The ZIP-215 patch** replaces the whole check with the library's default call,
   `ed25519.verify(sig, message, key)`: the mistake a developer would make. G-KAT catches it by its
   verdicts.
2. **The strict option itself** is held by a unit test that reads the calls made to the library:
   `Point.fromBytes(x, false)` and `verify(…, { zip215: false })`, as §4.4.2 requires. Without it,
   dropping the option would go unnoticed (harmless today, but §4.4.2 says MUST NOT).
3. **The edge cases are data,** `tests/kat/vectors/ed25519-edge-cases.json`, made once with the
   library's point operations from the public TEST seed of §4.4.11, so that the Python reference
   verifier can judge the same bytes in M5. Each signature records the verdict of §4.4.2 and the
   library default's, and the test checks both, so a case that stops telling them apart fails.
4. **Wycheproof's file is kept byte for byte,** with its licence, checked by its SHA-256. "Valid"
   cases must pass. "Invalid" and "acceptable" cases must fail.
5. **Malformed input:** a signature or key that is malformed is not valid (`false`). A block hash
   that isn't 32 bytes is a caller's mistake and throws, because a caller computes it itself.

## Consequences

- No threshold, gate or format changes.
- In M5, the reference verifier's checks read the same two files.
