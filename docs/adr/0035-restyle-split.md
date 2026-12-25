# ADR-0035: A restyle ships its baselines and its scenarios in separate PRs

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Amended by: ADR-0129 (restyles have no baselines, so nothing splits them from their scenarios)
- Slice: S1.2a (`m1/s1.2a-design-system`)
- Records: `docs/plan.md` Q1, default accepted by the owner on 2026-12-02.

## Context

§6.3 limits a `snapshot-update` PR to snapshots, baselines and the code that changes them, with no
owner-controlled file. `features/` is owner-controlled. So a slice that changes how an existing
page looks can't also add the scenarios for that look. The plan asked the owner whether to keep
that split or to allow new feature files in `snapshot-update` PRs (a `spec-change` to §6.3 and a
`gate-change` to the label rules).

## Decision

Keep the split. A restyle of an existing page ships in two slices:

1. A `snapshot-update` slice: code and changed baselines, each baseline with a one-line reason.
   Its red commit is a unit test, since it can't add a scenario.
2. The next slice: the scenarios for the new behaviour, in new feature files, run against the
   site the first slice built.

In M1 this applies twice: S1.2a and S1.2b (design system), S1.3d and S1.3e (home and navigation).

## Consequences

- No gate or spec change is needed.
- For one PR the restyle exists without its scenarios. The unit test in the first slice, G-A11Y
  and G-LH cover it in that time, and the owner sees the look on the preview.
