# ADR-0076: Markdown only; MDX is removed

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §3.1 (R-CNT-01), §4.1, §9 (D-23)
- Supersedes: ADR-0032 §2's "Markdown or MDX" for posts and work entries, and the MDX parts of
  ADR-0039 and ADR-0001.

## Context

Every published document is committed by hash and served as the exact bytes anyone can check.
MDX documents can `import` and `export` code and run components at build time. The rendered page
would then depend on code outside the document, and a document could carry logic no reader of
its bytes would see. No mock or real content needs MDX today.

## Decision

1. Posts and work entries are Markdown (`.md`) only. An `.mdx` file in a content root fails the
   build like any other path outside the publishable tree.
2. `@astrojs/mdx` is removed, and so are the two mock `.mdx` files.
3. Math and code keep working through the one Markdown pipeline (ADR-0039).

## Consequences

- A committed document fully determines its page's words.
- One dependency fewer.
- The removal happens in the slice that builds the publishable tree.
