# ADR-0103: G-BOUNDARY's details, the `snapshot` mutation area and the TEST-key allowlist

- Status: Proposed in the `gate-change/g-boundary` PR (S2.1). Accepted when the owner merges it.
- Date: 2026-12-14
- Change: gate-change
- Whitepaper: 0.13.1, §2.3, §2.4, §4.4.11, §6.1 (G-BOUNDARY, G-MUT, G-SECRETS, "When each gate
  change lands"), §6.4
- Implements: ADR-0074. Records the plan's S2.1 assumptions (`docs/plan.md`, Assumptions).

## Context

S2.1 brings G-BOUNDARY, which replaces G-HUMAN (ADR-0074), G-MUT's `snapshot` area at 90, and a
gitleaks exception for the TEST key. ADR-0074 and §6.1 leave a few details open, and the plan
made two assumptions that need an ADR in this slice.

## Decision

1. **G-BOUNDARY judges the files git tracks** (`git ls-files` under `src/content/`), which is
   "the tree being merged" in CI and the committed patch in G-SELF. Untracked files on a
   developer's machine don't count; they can't merge.
2. **Content files under `_mock/`** are `.md`, `.mdx`, `.yml` and `.yaml`, in any letter case.
   Each must be marked `mock: true`, the boolean: `"true"`, `false`, a missing key, a missing front
   matter, a YAML list or an empty file all fail, and invalid YAML fails. Other files under
   `_mock/` (an image, say) need no mark. Every file outside `_mock/` fails, whatever it holds.
3. **A file under `src/content/` that isn't a regular file fails, and is never followed.** A link
   could point into the editorial store (§2.5), and the gate must not read through it.
4. **G-BOUNDARY lands in S2.1, not with the `site.yml` move** (ADR-0074 §4). The owner moved
   `site.yml` out first (`23906bf`, 2026-12-12), so the gate is green on `master` from the start.
   It takes G-HUMAN's place in the run order (210).
5. **Two M2 `gate-change` PRs, not one** (S2.1, S2.8). §8 names one gate-change for the
   editorial boundary. G-MOCK, G-REDACT and G-FIT can change only after S2.7, because a
   `gate-change` PR can't carry the code they would judge. (G-COPY, once planned as S2.2, is
   dropped: ADR-0104.)
6. **G-MUT's `snapshot` area lands in S2.1,** with the boundary, rather than with the protocol
   core (§6.1). The projection (S2.5) is the first code in `src/lib/snapshot/`, and it decides what
   gets published, so it should meet 90 from its first commit. Until then the area has no score
   and passes. `mutation.other` no longer covers the folder.
7. **The TEST key lives in `tests/fixtures/chain/test-key.json`.** S2.16 creates it under this
   name. gitleaks allows exactly one secret, the public TEST seed of §4.4.11, and only in that
   file. The same seed anywhere else, or any other key in that file, still fails. Like the RFC
   8032 keys' entry, it matches the exact value, not a pattern.

## Consequences

- An agent can't get real content past CI by dropping its commit trailer, and neither can anyone
  else: the check no longer depends on how a commit is signed.
- S2.16 must name its key file `test-key.json`, or change this allowlist in a `gate-change`.
- The gate report shows G-BOUNDARY where G-HUMAN was. The gate report's test fixtures follow,
  because its test requires a manifest for every gate in its sample run.
