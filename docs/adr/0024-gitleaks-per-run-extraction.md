# ADR-0024: Each G-SECRETS run extracts gitleaks into a folder of its own

- Status: Proposed in the gate-change PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Branch: `gate-change/gitleaks-per-run-extraction`
- Amends: ADR-0012 (G-SECRETS), on where the binary is extracted only.

## Context

`gates/tests/secrets.test.ts` failed in about half of full gauntlet runs, a different test each
time, and passed when run alone. G-SECRETS deleted and re-extracted the gitleaks binary into one
shared folder, `.cache/tools/gitleaks/8.30.1/bin/`, on every run. Its tests link their throwaway
repositories to the same `.cache/tools`. In the full gauntlet the G-SECRETS gate and the shared
Vitest step run at the same time, so one run could delete the binary while another was about to
run it. The run that lost found no gitleaks and failed.

The gate already failed closed (no report, or a nonzero exit with no findings, fails it), so the
race only ever caused false failures, never a missed secret.

## Decision

1. **One folder per run.** Each run extracts gitleaks into a new folder made with `mkdtemp`, named
   `run-*`, under `.cache/tools/gitleaks/<version>/`. When the scan ends (pass, fail or error)
   the run removes that folder. If extraction itself fails, the run removes the folder and fails.
   No run ever deletes or replaces a binary another run uses.
2. **Where the folder lives.** Under `.cache/tools`, not the system temporary directory. The old
   `bin/` folder there was known to allow running programs on every machine and CI runner that
   runs the gate. Some systems mount `/tmp` so that it can't run programs, and the gate would then
   fail there for a reason unrelated to secrets. If a run is killed before it cleans up, it can
   leave a `run-*` folder behind. It's ignored, like the rest of `.cache/`, and no later run reads
   it.
3. **The archive stays shared and checked.** The downloaded archive is still cached once in
   `.cache/tools` and checked against its pinned SHA-256 on every run, before anything is
   extracted. A wrong checksum still deletes the archive and fails the gate.
4. **First download is renamed into place.** A run writes a new download under a name of its own
   (`<archive>.<random>.download`) in the same folder, then renames it to the archive's name. A
   rename within one folder is atomic, so no run can read a partly written archive. The temporary
   file is removed if the write fails.
5. **Unchanged.** The verdict logic, the allowlist (`gates/gitleaks.toml`), the pinned version and
   checksums, the manifest and every threshold.

## Tests

- Two gate runs started from the command line at once, sharing `.cache/tools`. A stand-in `tar` on
  their `PATH` holds them so they always overlap the way the race did: the first has extracted
  gitleaks and is about to run it while the second starts its own install. Both must finish with
  the right result (a pass and a fail with the right finding). This test failed on the old code
  every time.
- The run's folder is gone after a pass, a fail and an error. A second install gets a different
  binary, which still works after the first one removes its own. A failed extraction leaves no
  folder. A first download leaves only the archive. A failed download, or a checksum mismatch,
  leaves nothing.
- The download from the GitHub release is tested with `fetch` stubbed, and the two fail-closed
  branches (no report; nonzero exit with no findings) with a stand-in gitleaks. Before, tests
  reached these only when the tool cache was empty or when the race happened, so coverage of
  `gates/scripts/secrets.ts` could drift between runs. It's now 100% on every run.

## Consequences

- Concurrent runs (the gate and its tests in the full gauntlet, or two checkouts sharing a cache)
  no longer interfere with each other.
- Each run pays for one extraction, as before. The extra cost is one folder creation and removal.
- Existing checkouts keep an unused `.cache/tools/gitleaks/<version>/bin/` folder until `.cache/`
  is cleared. Nothing reads it.
