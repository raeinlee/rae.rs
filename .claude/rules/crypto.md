---
paths:
  - "src/lib/crypto/**"
  - "src/lib/chain/**"
---

# Cryptography and chain code

These formats are the spec (whitepaper §4.4). Any change to a format bumps its version and needs an
ADR. Code here is tested like cryptography: property tests, known-answer tests, mutation score at
least 90 (G-MUT), golden outputs (G-GOLD). This file summarizes the whitepaper; where they differ,
the whitepaper wins.

## Rules

- Production cryptography comes only from `@noble/*` (`@noble/hashes`, `@noble/curves`). Never
  hand-roll a hash, signature or curve (P9). Hand-written math is allowed only for the
  educational toy curve (§3.3), and it is tested like cryptography.
- Same input, same bytes: no `Math.random()`, clock, locale or environment in anything hashed or
  rendered (P6, R-NFR-08; G-GOLD and G-REPRO catch it).
- Hex is lowercase. Hashes are SHA-256.
- Write the failing test first. Known-answer vectors go in `tests/kat/`, property tests in
  `tests/property/`, golden outputs in `tests/golden/`.

## Canonical post bytes (v1, §4.4.1)

1. Read the file as UTF-8 and strip any BOM.
2. Split the YAML frontmatter from the body.
3. Build the header object `{ title, summary, tags, lang, math }`, with `tags` sorted and
   deduplicated. Serialize it with JCS (RFC 8785). `date` and `draft` are excluded.
4. Normalize the body to Unicode NFC. Convert CRLF and CR to LF. Remove trailing newlines, then
   add exactly one LF. Change no other whitespace (Markdown hard line breaks depend on it).
5. `canonical = JCS(header) + "\n\n" + body`.

Required property tests: CRLF, BOM, NFD input, frontmatter key order and tag order don't change
the result, and canonicalization is deterministic.

## Block header and ledger entry (v1, §4.4.2)

```json
{
  "bits": 16,
  "content": "<64 hex>",
  "height": 12,
  "kind": "post",
  "nonce": 48213,
  "note": null,
  "prev": "<64 hex>",
  "ref": null,
  "slug": "merkle-trees-for-humans",
  "time": 1764201600,
  "v": 1
}
```

- `kind` is `genesis`, `post` or `amend`.
- `ref` is the original post's height for `amend`, otherwise `null`.
- `note` is the amendment reason for `amend`, otherwise `null`.
- `time` is Unix seconds, UTC. It is self-asserted; OpenTimestamps provides the external proof.
- `blockHash = SHA-256(UTF-8(JCS(header)))`, lowercase hex. With the proof of work, block hashes
  start with `0000`.
- A ledger entry is `{ "header": { … }, "hash": "<blockHash>" }`. Entries never change after
  they are appended; signatures and timestamp proofs live in separate files. Change the ledger
  only through the `pnpm chain:*` scripts.

## Merkle tree (§4.4.3, RFC 6962 §2.1)

- Leaf: `SHA-256(0x00 ‖ blockHash)`. Node: `SHA-256(0x01 ‖ left ‖ right)`.
- For n > 1 leaves, split at the largest power of two smaller than n.
- Never duplicate the last leaf (the Bitcoin approach, CVE-2012-2459).
- Leaves are all blocks, genesis and amendments included, in height order. Inclusion proofs are
  RFC 6962 audit paths.

## Fingerprint (§4.4.4)

- Input: the 32-byte block hash, bits read most significant bit first from byte 0. The cell at
  row r, column c is `bit[16r + c]`.
- SVG: `viewBox="0 0 16 16"`, one merged `<path>` for set bits, `fill="currentColor"`,
  `shape-rendering="crispEdges"`, `role="img"`, and an `aria-label` built from the fingerprint
  label in `site.yml` with the block height and the first 16 hex characters of the hash. Never
  hard-code the label (§2.3, OD-5).
- Unset bits are not drawn. A variant with muted dots MAY be used in lists.
- Text form, for the CLI and `/chain.json`: rows of `██` (set) and `··` (unset).
- The same hash produces a byte-identical SVG (golden test).

## `/chain.json` (§4.4.5)

```json
{
  "version": 1,
  "tip": "<hash>",
  "merkleRoot": "<hex>",
  "publicKey": "<hex> | null",
  "blocks": [
    { "header": { … }, "hash": "…", "sig": "<hex> | null", "ots": "none | pending | confirmed:<btc-height>" }
  ],
  "proofs": { "<height>": ["<hex>", "…"] }
}
```
