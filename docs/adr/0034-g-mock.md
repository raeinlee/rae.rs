# ADR-0034: G-MOCK

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Slice: S1.1c (`m1/s1.1c-g-mock`)
- Follows: ADR-0033 (mock fallback and production rules).

## Context

§6.1 defines G-MOCK: a production build of the sample content under `tests/` has 0 mock items,
0 mock strings and doesn't use the fixtures ledger, and from S7.2 (`mock.enforceOnRepo`) neither
does the repository's own production build. The plan (S1.1c) adds that the ledger check "reads a
build record the M2 ledger loader writes (S2.3)". It doesn't say what counts as a mock string,
and the record has no format yet. Once this gate is on `master` it is locked, so whatever it
checks for the ledger has to be written now.

## Decision

1. **What it builds.** A production build (`SITE_ENV=production`) of `tests/fixtures/sample-site/`
   in a clean copy of the repository, so the working tree's `dist/` and caches are untouched.
   With `mock.enforceOnRepo` true, a second production build of `src/content/`.
2. **Mock items.** The build failing fails the gate, with the end of its output: that is how the
   site rejects a `mock: true` entry or missing copy (ADR-0033 §4). The gate also reads the
   content folder itself and fails on any file outside `_mock/` marked `mock: true`, so it doesn't
   rely only on the loader it guards.
3. **Mock strings.** Every string in `src/content/_mock/site.yml` with at least two words, and the
   title of every mock entry with at least two words. One-word values such as `lang: en` or the
   title "π" would match unrelated text. Each file in `dist/` is compared after the same
   normalization G-REDACT uses (character references, escapes, case, white space), so `&#39;`
   can't hide a match. A failure names the `dist/` file and the mock file and field, not the text.
4. **The fixtures ledger.** Instead of a build record, the gate reads `ledger/fixtures/chain.json`
   (R-CRY-03) and fails when any file in `dist/` shows one of its block hashes (§4.4.2). This
   checks the build's output rather than trusting a record written by the code under test, and
   needs no file format invented ahead of M2. Until S2.3 creates the file there is nothing to
   compare, and the gate says so in its output. A fixtures ledger it can't read fails the gate.

## Consequences

- S2.3 needs no gate change: once the fixtures ledger exists, G-MOCK compares its hashes.
- A ledger whose blocks leave no hash in `dist/` passes. Until pages show hashes (S2.8), a build
  that read the fixtures ledger without publishing any of it isn't caught, but nothing of that
  ledger reaches visitors either.
- Mock body text is not searched, only site copy and titles. Bodies render on pages that also
  show the title, so the title catches them.
- The gate adds about 2 s to the PR gauntlet (one Astro build of the sample site).
