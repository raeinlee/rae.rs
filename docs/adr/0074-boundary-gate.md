# ADR-0074: The boundary gate replaces G-HUMAN

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §2.3, §3.6 (R-PUB-05), §6.1, §6.4
- Supersedes: ADR-0016 §1 to §3 (which commits G-HUMAN reads, what an agent signature is, what a
  commit touches). ADR-0016's CODEOWNERS and branch-protection parts stay.

## Context

G-HUMAN rejects a PR when a commit signed by an agent touches real content under
`src/content/**` outside `_mock/`. It assumes real content lives in the repository and that
agent commits can be recognized by their trailers.

Real content now never enters the engineering repository (ADR-0072). What has to hold is
simpler and stronger: the repository contains no real content at all, whoever committed it.

## Decision

The simplest check that states this directly:

1. **The boundary gate, `G-BOUNDARY`,** runs on every PR over the tree being merged, not over
   commit metadata. It fails when:
   - any file exists under `src/content/` outside `src/content/_mock/`;
   - a content file under `src/content/_mock/` (Markdown, YAML) is not marked `mock: true`.
2. Sample sites for build scenarios stay under `tests/fixtures/`. They hold fictional,
   agent-written copy that isn't mock-marked, so that a production build of them succeeds
   (ADR-0033 §7). They are never deployed, and G-MOCK keeps proving production rules on them.
3. **Self-test patch:** add an unmarked post under `src/content/posts/`.
4. The gate lands in the gate-change of the slice that moves `src/content/site.yml` out of the
   repository. Before that, the gate would be red on `master`.

## Consequences

- The check no longer depends on how a commit is signed, so it holds for any agent and any
  tool, and for the owner's own commits too.
- The edit hook keeps blocking agents from `src/content/**` outside `_mock/` during a session
  (§6.7). The gate is the authority in CI.
- G-HUMAN's script, manifest and patch are removed in the same gate-change.
