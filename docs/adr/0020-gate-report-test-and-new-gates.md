# ADR-0020: The gate report test no longer breaks when a gate is added

- Status: Proposed in this gate-change PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Change type: gate-change (owner-directed)

## Context

`gates/tests/gate-report.test.ts` had a test, "counts every gate manifest in gates/gauntlet/",
that required the sample run in `gates/tests/fixtures/gate-report/head/` to list exactly the
gates that have a manifest in `gates/gauntlet/`, and the report header to show that many gates.
The sample run is a fixed snapshot of 24 gates. So any slice that adds a gate (S0.9a adds
G-HEADERS) failed this test, although the report itself was correct. The fixtures and the test
are owner-controlled, so the slice could not fix it.

## Decision

The test now checks only that every gate in the sample run still has a manifest. It is renamed
"has a manifest in gates/gauntlet/ for every gate in the sample run". It also checks the sample
run is not empty, so the check can't pass vacuously.

Nothing else changes: not the fixtures, not `expected.md`, not any gate, manifest or threshold.

## Consequences

- Adding a gate no longer breaks the gate report tests.
- Removing or renaming a gate that the sample run lists still fails the test, so the fixture
  can't silently drift from the real gates in that direction.
- The header count ("23/24 passed, 1 skipped") is still checked by the golden-output test against
  `expected.md`; it is the sample run's count, not the number of manifests.
- New gates are not shown in the sample run until the owner updates the fixtures.
