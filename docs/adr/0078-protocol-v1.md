# ADR-0078: Protocol v1: state blocks, mined then signed once, with exact signature rules

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: spec-change, protocol v1 freeze (`spec-change/snapshot-ledger-protocol`)
- Whitepaper: 0.11.0, §4.4.1, §4.4.2, §4.4.6, §4.4.7, §4.4.8, D-25, D-26, D-27
- Supersedes: whitepaper 0.9.0 §4.4.2 (the per-post block header with `kind`, `ref`, `note` and
  `bits`, and the ledger entry `{header, hash}`), §4.4.5 (the old `/chain.json`), and the note in 0.10.0
  §4.4 that deferred these formats.

## Context

Whitepaper 0.10.0 set the direction: one block per authorized state of the whole site, signed only by the
owner in the Signer account. It left the byte formats to this version. Several implementations must agree on
every byte: the site and its build, `/verify/`, the publication tool, the signer, the ledger repository's CI,
and a Python reference verifier written from the whitepaper alone (R-CRY-18). A record that one accepts and
another rejects would split what visitors are told.

Three constructions were compared. Signing every mining attempt needs about 65,536 signatures per block, which
rules out a hardware key. Signing the body and then mining the nonce lets anyone re-mine a block. Mining first
and signing the mined hash once needs one signature, keeps the nonce under the signature, and makes mining a
matter of milliseconds.

Before freezing, two questions were tested. The canonical JSON form (RFC 8785) was compared with Python's
`json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)` on 50,000 generated values within a
restricted profile. All matched. Outside the profile, they diverge on non-ASCII key order, floats, unpaired
surrogate escapes and integers of 2^53 or more. Ed25519 was compared between `@noble/curves` in strict mode,
PyNaCl (libsodium) and `cryptography` (OpenSSL) on the Wycheproof vectors and the "Taming the many EdDSAs"
cases. `@noble` and PyNaCl agreed on all 210 Wycheproof vectors. `cryptography` accepts small-order public
keys. And under a valid key, the key holder can make a signature whose R carries a small-order component:
`@noble`'s cofactored check accepts it, and libsodium's and OpenSSL's cofactorless checks reject it. No
public vector set contains that case, so vectors alone can't give exact agreement.

## Decision

1. **The JSON profile:** objects with unique ASCII keys, arrays, strings of Unicode scalar values, booleans,
   and integers 0 ≤ n < 2^53. Every protocol document is `JCS` of a value in the profile. Verifiers parse
   strictly and require the bytes to equal `JCS(parsed)`, with the integer range checked explicitly.
2. **Blocks** (D-25): an ordinary header `{v:1, height, prev, time, root, code, nonce}`; `H =
   SHA-256(JCS(header))` with at least 16 leading zero bits, the nonce counting up from 0; one Ed25519
   signature over `"vpw-block-v1\n" ‖ H`; the record `JCS({header, sig})`, with no trailing line feed. The
   difficulty is fixed by `v`.
3. **Exact signature rules** (D-27): a signature is valid only if S < ℓ, the key and R both satisfy the
   point predicate (a canonical encoding, not of small order, torsion-free), and [S]B = R + [k]A. With A and R
   in the prime-order subgroup, the cofactored and cofactorless equations accept the same signatures, so
   every implementation agrees by construction. The predicate is checked with library functions only:
   `Point.fromBytes(x, false)`, `isSmallOrder()` and `isTorsionFree()` in `@noble/curves`, with
   `{ zip215: false }` on every verify; `crypto_core_ed25519_is_valid_point` in PyNaCl. No curve
   arithmetic is written by hand.
4. **Genesis** (D-26) is an identity-only exception: `{v:1, height:0, prev:0×64, time, msg, key, nonce}`,
   self-signed, committing no content and no software. Block 1 is the first content state. The pin,
   `chain.pin.json`, holds `{genesis, key}`.
5. **Verification** is specified as algorithms for a record, a chain, the website and one document
   (§4.4.7). Two valid records at one height are reported as equivocation, and the canonical one is the record
   accepted into the ledger repository (§4.4.8).
6. **The freeze.** Once whitepaper 0.11.0 is on `master`, these rules change only through protocol v2, with
   an ADR. Records with `v` = 1 verify under them forever.

## Consequences

- G-KAT keeps the adversarial Ed25519 vectors (Wycheproof; small-order, mixed-order and non-canonical keys
  and R; the torsion-R signature; the vector that ZIP-215 wrongly accepts) as cases both implementations must
  judge alike. Self-test patches drop the R check and switch on ZIP-215; G-KAT must fail on both.
- `prev` doesn't commit to the previous signature. This is harmless: under these rules a signature is
  unique, and the stamped record covers it.
- A block file's `sha256sum` doesn't start with `0000`. H is `jq -cjS .header < record | sha256sum`.
- The first two bytes of H are zero, so a fingerprint's first row is always empty.
- `code` inherits git's SHA-1 (§10).
