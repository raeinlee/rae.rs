# ADR-0133: A check earns its place, and CI time is a budget

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-26
- Requirements: none changed
- Change: whitepaper 0.21.2, §2.1
- Builds on: ADR-0126 and ADR-0129 (gates narrowed or removed), ADR-0132 (counting before adding)

## Context

The gauntlet grew one reasonable check at a time until it slowed the project it protects. The owner has
since had mutation testing narrowed and moved to the nightly run (ADR-0126), and the pixel comparison
removed (ADR-0129). CI's time was then cut by running jobs side by side, and that is nearly used up.
GitHub runs 20 jobs at once for a free account, across all its workflows.

Measured on 2026-12-26 (runs 51936368427, 51932266018 and 51933218840):

| Run | Wall time | Jobs at once |
|---|---|---|
| Ordinary PR, or a push to `master` | 5 to 6 min | 7 |
| `gate-change` PR, with G-SELF | 14 min | 14 |
| Nightly | 23 min | 7 |

| What | Cost |
|---|---|
| One more page measured by G-LH | about 30 s |
| One more page of the site, in G-A11Y | about 7 s |
| One more browser scenario, in Firefox, the slowest engine | about 1.5 s |
| One more self-test patch in `selftest-rest` | about 25 s |
| One more second in `pnpm build` | 1 s in almost every job, scenario and patch that builds |

## Decision

1. **A check earns its place.** Whoever adds a gate, scenario, self-test patch, job or measured page names
   the realistic mistake it catches that nothing else does. The test is the cost of missing it: something
   that can't be undone after publication, or a false trust signal, is worth a check.
2. **The cheapest layer that catches it:** a unit test, then an existing gate, then a browser scenario.
3. **The budget:** an ordinary PR's CI stays under about 7 minutes, and a `gate-change` PR's under about
   17. A PR that adds more than 30 seconds says so, and offers what to cut.
4. **No gate enforces this.** It is guidance in `CLAUDE.md`, §2.1 and the testing rules. A gate that
   measured CI time would be noisy, and would be the mistake this ADR is about.

## What M4 adds

An estimate from the costs above, not a measurement:

- **An ordinary PR:** about 1 minute more. G-LH measures two more pages, `/chain/` and `/verify/`, which
  makes it the slowest job, at 4.5 to 5 minutes. Three more pages and about 20 scenarios add half a minute
  each to jobs that have room.
- **A `gate-change` PR:** 2 to 3 minutes more, for five new self-test patches and the longer G-LH.
- **The risk is the build:** the fixture chain and the OG images run in every `pnpm build`, which takes 2 to
  3 seconds in CI's browser jobs today. Both slices report the build time before and after.

## Consequences

- Some small mistakes will reach `master` and be fixed in the next PR. That is accepted.
- Every existing gate, limit and rule stays. Removing a check is still the owner's decision, in a
  `gate-change` PR.
