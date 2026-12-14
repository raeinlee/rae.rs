# ADR-0108: The preparation step: what each mode copies, and how production avoids drafts/

- Status: Proposed in the S2.6 PR (`m2/s2.6-prepare`). Accepted when the owner merges it.
- Date: 2026-12-14
- Change: none to the whitepaper
- Whitepaper: 0.17.0, §2.3, §4.4.5, §4.6.1, R-PUB-04, R-PUB-05, R-CNT-10
- Builds on: ADR-0072 (the publishable tree), ADR-0073 (build modes)

## Context

S2.6 builds the preparation step: it fills the single content root that each build reads
(§4.6.1). The spec leaves some details open. One of them reads as a contradiction: R-PUB-05 says
production builds "never open `drafts/`", and also that they fail "on an id used both in the tree
and in `drafts/`".

## Decision

1. **Production looks up, never opens.** For each file it publishes, production asks whether
   `drafts/` holds the same path: one existence check per path, which reads no file and lists no
   folder. It never lists `drafts/` and never reads a file in it, so no draft's bytes can reach a
   production build, and an id in both places still fails. The unit tests prove it with a
   file-access probe on `node:fs`. With `drafts/` full of files production would refuse, the only
   calls under `drafts/` are those existence checks.
2. **Preparation copies sources byte for byte and decides only eligibility:** the allowlist
   (§2.3, with §4.4.3's id grammar), a `draft` key (refused in every mode, as in the projection,
   ADR-0107), an item marked `mock: true` (refused in production), and a path in both places. It
   reads only the front matter or YAML it needs for those. The projection (§4.4.5) checks
   everything else. Symbolic links and other non-regular files are refused, as G-BOUNDARY refuses
   them. Empty folders hold nothing and are ignored.
3. **`private`:** the tree, plus each draft at the path publishing it would give, so its
   document is byte-identical (R-PUB-04). `drafts/` may hold any allowlisted path, `site.yml`
   included. `preview.json` is `{"drafts":[…]}`, the drafts' source paths sorted. A type (`site.yml`,
   posts, work, log) with no document in the tree or in `drafts/` falls back to the mock tree's
   documents of that type, which carry `mock: true`, so the build shows the mock marker.
   Items marked mock in the tree are allowed: only production refuses them.
4. **`preview`:** the mock tree (`src/content/_mock/`) only, under the same allowlist, and never its
   `drafts/`.
5. **The target folder must not exist yet,** so nothing from an earlier preparation (a
   `preview.json`, a removed document) can survive into a build.
6. The step lives in `src/lib/content/prepare.ts`, in the strict tier (§6.1: the editorial
   boundary). S2.7 makes every build run it.

## Consequences

- R-PUB-05's two rules hold together. A production build learns only whether a path exists
  under `drafts/`, never what a draft says.
- A stray file in the owner's store, `.DS_Store` included, stops a production preparation and
  names the file. The store must hold only the publishable tree and `drafts/`.
- Mock drafts in `src/content/_mock/drafts/` (S2.7) are never part of a `preview` build.
