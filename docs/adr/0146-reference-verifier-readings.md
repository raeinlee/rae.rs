# ADR-0146: How the reference verifier reads what §4.4 leaves open

- Status: Proposed in the S5.12a PR (`m5/s5.12a-reference-verifier`). Accepted when the owner merges it.
- Date: 2026-12-30
- Requirements: R-CRY-18
- Whitepaper: 0.21.3, §4.1, §4.4.2, §4.4.3, §4.4.7, §4.4.8; no change to it
- Builds on: ADR-0082 (Python, `hashlib` and PyNaCl)

## Context

`tools/reference-verifier/` was written by an agent whose folder held the whitepaper and nothing else of
this repository. It reported every place where the text allows more than one reading. Protocol v1 is
frozen, so these readings change no format and no block. They matter when the two verifiers must agree
(S5.12b, S5.12c).

## Decision

1. **Two different valid records at one height make a chain invalid,** reported as `equivocation`, even
   when they share a hash and only the signature differs. It is named before the broken link it causes.
2. **`/chain.json` must parse strictly and hold the same records as `/chain/<h>.json`.** §4.4.7 gives this
   no step, so it is reported as `mirror.1` and `mirror.2`.
3. **A listed file that the source says doesn't exist makes the result invalid.** A time-out, a refusal, a
   server error or a redirect is "could not check", never a verdict. So is a missing `/chain.json` or
   `/manifest.json`, and a malformed pin.
4. **A website whose chain holds only genesis is invalid** at website step 1. The chain alone is valid,
   with a note that it commits no content.
5. **A checkpoint needs the whole chain to be valid,** up to the tip.
6. **It has limits of its own:** 1 MiB for a record, 16 MiB for a document, a manifest or `/chain.json`,
   and 100,000 blocks. Past them it could not check.
7. **PyNaCl 1.6.2 or later.** The verifier tests a known bad point each time it starts, and gives no verdict if
   the library accepts it.

## Consequences

- **A document proof doesn't prove the number of documents.** The root doesn't commit to the tree's size, so
  one proof can check for two sizes. Inclusion still holds, and checking the whole website rebuilds the
  tree. The README says so.
- Left for a `spec-change`, if the owner wants the text to say it: the readings above, the Unicode version
  behind the NFC rule for genesis's message, and that `$` in Python also matches before a final line feed.
- S5.12b compares the two verifiers on the adversarial cases, by the step each names.
