# ADR-0006: The sample library, and how G-UNIT, G-KAT and G-COV run

- Status: Proposed in the S0.3a PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.3a (`m0/s0.3a-unit-gates`)

## Context

S0.3a adds three gates (§6.1):

- G-UNIT: "100% pass. Each property test runs at least 1,000 cases in CI."
- G-KAT: SHA-256 against NIST CAVP short-message vectors, and Ed25519 against RFC 8032 §7.1. JCS
  vectors follow in S2.1.
- G-COV: `src/lib/**` at 98% or more for lines, branches and functions; the whole repo at 90%.

They need a library to test. `docs/plan.md` chose a small sample library that later milestones
reuse, and asked for this ADR. The gates and their settings lock once they are on `master`
(§2.4), so they must already work for every later slice. The spec leaves open:

- what the library's functions do exactly;
- how a gate proves that each property test ran 1,000 cases, and how a test is kept from
  choosing fewer;
- what "whole repo" means for coverage, and how a file is kept from escaping it;
- where the test settings live, given that `vitest.config.ts` is not owner-controlled
  (ADR-0002 §7);
- what `test:fast` runs.

## Decision

### 1. The sample library

| File | Does |
|---|---|
| `src/lib/crypto/hex.ts` | `bytesToHex`: two lowercase digits per byte. `hexToBytes`: reads either letter case, and throws a `RangeError` on an odd number of digits or any other character, signs and `0x` included. |
| `src/lib/crypto/hash.ts` | `sha256` and `sha256Hex`, through `@noble/hashes` (P9: no hand-rolled cryptography). |
| `src/lib/chain/pow.ts` | `leadingZeroBits`, and `meetsDifficulty(hash, bits)`: true when the hash, read as a big-endian number, is below the target 2^(256 − bits). |
| `src/lib/crypto/bits.ts` | `bitAt`, and `bitGrid`: a 32-byte hash as 16 rows of 16 cells, `██` for a set bit and `··` for an unset one, bit 16r + c at row r, column c (§4.4.4). |

- **The difficulty check is a comparison with a target,** as in Bitcoin, not a count of zero
  bits. The two are equivalent, and a property test checks that they agree. The comparison is
  where §6.4's patch ("change `<` to `<=`") has something to change: with `<=`, the hash equal to
  the target, which has one leading zero bit too few, would pass. A unit test checks exactly that
  hash.
- `bitGrid` returns the rows joined by line breaks, with none after the last row. It accepts only
  32-byte hashes, the size §4.4.4 defines.
- The hex functions are not cryptography, so they are written here rather than imported.

### 2. Known-answer vectors

- **SHA-256:** `tests/kat/vectors/SHA256ShortMsg.rsp` is NIST's file, byte for byte, CRLF line
  endings included. It comes from the SHAVS byte-oriented test vectors on the CAVP Secure Hashing
  page (`shabytetestvectors.zip`, SHA-256 `929ef80b…c9b8`, downloaded 2026-11-29). The file's own
  SHA-256 is `75e1cb83…283c`, written in the test so a changed file is noticed by its reader. The
  test parses all 65 vectors (0 to 512 bits) and checks that it read all of them.
- **Ed25519:** `tests/kat/vectors/ed25519-rfc8032.json` holds the five §7.1 vectors, copied from
  the RFC text (`rfc8032.txt` from rfc-editor.org) with the line breaks removed. The script that
  copied them checked each message's length against the length the RFC prints. For each vector,
  the test derives the public key, signs, verifies, and checks that a flipped bit and a changed
  message are rejected. It runs against `@noble/curves`, which the site uses for signatures.
- G-KAT runs everything under `tests/kat/`, so the JCS vectors (S2.1) are new files.

### 3. Where the test settings live

`gates/vitest.config.ts` holds every setting the three gates depend on. The gates run Vitest with
`--config gates/vitest.config.ts`. The root `vitest.config.ts` only re-exports it, so `pnpm test`
runs the same way, but editing the root file changes no gate.

- **Projects.** `unit` runs `tests/unit/`, `tests/property/` and `gates/tests/`. `kat` runs
  `tests/kat/`. `golden` runs `tests/golden/` for G-GOLD (S0.3b). A gate runs a whole project.
- **Fixed flags.** Every gate run adds `--update=none`, so a gate never writes snapshots, and
  `--allowOnly=false`, so `.only` fails instead of quietly skipping other tests.
- **Timeouts.** 30 seconds per test and per hook, instead of Vitest's 5. Gate tests start git and
  Node processes. On a machine under load (load average 10 to 12 on 10 cores) seven of them took
  longer than 5 seconds and failed although nothing was wrong. A test that hangs still fails.

### 4. G-UNIT and G-KAT: `gates/scripts/vitest-gate.ts <project>`

One script runs both gates, and G-GOLD in S0.3b. It runs the project with Vitest's JSON reporter
and fails unless:

- at least one test ran, every test file loaded, and every test passed;
- no test was skipped, pending, a todo or disabled. G-LINT already rejects `.skip`, `.only` and
  `.todo` in code (ADR-0002 §7); this catches the same at run time, whatever form it takes;
- every property ran at least `unit.propertyRuns` cases (`gates/thresholds.json`), and none
  failed or was interrupted;
- every passing test under `tests/property/` ran at least one property;
- no test file changes how fast-check runs properties (below).

**How property runs are counted.** `gates/vitest/property-setup.ts` is Vitest's setup file for
every project. It:

- sets fast-check's global `numRuns` to `unit.propertyRuns`, so tests never choose it;
- installs a global fast-check plugin (`installGlobalPlugin`, fast-check 4.10 and later). Its
  `onAllRunsComplete` hook receives each property's run details: the cases it actually ran
  (`numRuns`), whether it failed, and whether it was interrupted. With `PROPERTY_RUNS_DIR` set,
  which G-UNIT does, it writes one JSON line per property, with the test file and test name.

So the gate measures cases run, rather than reading settings. A test that asks for fewer cases,
or stops early with a time limit, is caught by its count. A failed property is caught even when a
custom reporter keeps the test from failing.

Two settings could hide a property from the count, so test files may not use them: the run
options `noGlobalPlugins` and `noDefaultPlugins`, and the functions `configureGlobal`,
`resetConfigureGlobal` and `installGlobalPlugin`. The gate finds them as code with the TypeScript
parser, so a mention in a string or a comment doesn't count. A property test can still choose
more cases, a seed, or anything else.

**For the gate report:** `value`, for example `516/516 tests passed; 14 properties, fewest cases
1000`; `metrics` with the counts; and every property with its case count.

### 5. G-COV: `gates/scripts/coverage.ts`

- **Scope** (`gates/scripts/coverage-scope.ts`): every script file under `src/`, `scripts/` and
  `gates/scripts/`, except type declarations (`.d.ts`, `.d.mts`, `.d.cts`) and `src/generated/`.
  `docs/plan.md` says "TypeScript". The gate also counts JavaScript (`.js`, `.mjs`, `.cjs`,
  `.jsx`), because `src/lib/` may hold it (ADR-0005) and it would otherwise escape. That is
  stricter than the plan, not looser. Tests and configuration live outside these directories.
  `.astro` files are not measured: V8 coverage can't see them. The pages' behavior is covered by
  the acceptance gates from S0.4a.
- **Every file in scope must have coverage data.** The gate lists the repository's files
  (ADR-0005 §1) and fails on any file in scope that the coverage report doesn't contain. Vitest
  also reports files that no test loads, at 0%.
- **The library** is `src/lib/**`, held to `coverage.lib.*`. The whole scope is held to
  `coverage.repo.*`. Percentages are pooled over files (covered over total), not averaged. A
  metric with nothing to count is 100%. Limits are compared without rounding, so 97.999% fails
  98%. Reports round down to two decimals.
- **The gate judges coverage only.** Coverage is measured even when a test fails
  (`reportOnFailure`). G-UNIT reports the failing test; G-COV says that tests failed.
- **Child processes.** Many gate tests run a gate script as a child process. Vitest's
  `autoAttachSubprocess` counts that code too. Without it, the gate scripts' coverage reads 82%
  of lines instead of 99%.
- **For the gate report and the ratchet:** `value`, for example `src/lib 100% lines, 100%
  branches, 100% functions; repo 98.92% lines, 91.45% branches, 99.13% functions`, and `metrics`
  keyed by the limit names (`coverage.lib.lines` and so on), which G-RATCHET (S0.6a) compares with
  `master`.

**A limit of the measurement.** Branches that run only in a child process are under-counted:
both arms of a conditional the tests clearly exercise can show 0. The cause is in how Vitest merges
a child's coverage with the same file loaded in the test process. So every gate script from this
slice on keeps its logic in exported functions that tests call in the test process, and its entry
point is a single call. The two new scripts reach 100% of their branches this way. The S0.2 gate
scripts can't be changed (they are locked); their branches that run only in a child process are
counted as missed. Today the repo stands at 91.45% of branches, 8 branches above 90%.

### 6. `test:fast`

`vitest run --project unit --project kat --changed`: the unit, property, gate and known-answer
tests related to uncommitted changes, through the module graph. With nothing changed it exits 0.
After a change to `src/lib/chain/pow.ts` it ran 2 of 19 test files in 3.6 seconds (wall time,
`pnpm` included). The owner turns it on in the Stop hook after this slice merges (§6.7).

### 7. Dependencies

No package beyond ADR-0001. This slice installs, at ADR-0001's versions:

| Package | Version | Where | Why there |
|---|---|---|---|
| `@noble/hashes` | 2.4.0 | `dependencies` | Hashing in the built site (§4.3). |
| `@noble/curves` | 2.4.0 | `dependencies` | Ed25519 for signatures (R-CRY) and `/verify/`. Only the known-answer tests use it so far. |
| `fast-check` | 4.11.0 | `devDependencies` | Property tests. 4.10 added the global plugins this ADR relies on. |
| `@vitest/coverage-v8` | 5.1.2 | `devDependencies` | V8 coverage, matching Vitest 5.1.2. |

APIs were checked on 2026-11-29 against the installed packages: Vitest 5.1.2's configuration
types and CLI help (`projects`, `coverage.include`, `autoAttachSubprocess`, `reportOnFailure`,
`--changed`, `--update`, `--allowOnly`), fast-check 4.11.0's type definitions (`configureGlobal`,
`installGlobalPlugin`, `RunDetails`, `noGlobalPlugins`, `noDefaultPlugins`), and the READMEs of
`@noble/hashes` and `@noble/curves` 2.4.0 (imports end in `.js`; `ed25519.getPublicKey`, `sign`
and `verify` take bytes).

## Consequences

- A property test is a plain `fc.assert(fc.property(...))`. The number of cases is never in the
  test.
- A new test directory under one of the projects needs no manifest change. A new project, or a new
  coverage directory, is a `gate-change` PR to `gates/vitest.config.ts` or
  `gates/scripts/coverage-scope.ts`.
- Gate scripts written from now on keep their entry point to one call, so their branches are
  measured.
- Raising G-COV's repo-wide margin above 8 branches means more tests in the test process for the
  S0.2 gate scripts, as new files in `gates/tests/`.
