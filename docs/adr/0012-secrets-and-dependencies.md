# ADR-0012: Secrets, and the first two dependency checks

- Status: Proposed in the S0.5c PR, which stays a draft until the owner decides G-DEPS's license
  rule (below). Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.5c (`m0/s0.5c-supply-chain`)

## Context

S0.5c adds two gates (§6.1):

- G-SECRETS: gitleaks finds 0 secrets. `docs/plan.md`: a pinned version with a verified checksum,
  run over the PR's commits, with an allowlist that covers only `gates/selftest/`. ADR-0005 adds
  that gitleaks should run with `--ignore-gitleaks-allow`.
- G-DEPS: 0 high or critical vulnerabilities from `pnpm audit`; licenses on the allowlist, with
  LGPL-3.0 and MPL-2.0 allowed only for development tools; and every package in `package.json`
  named in an ADR (P9).

## Decision

### 1. G-SECRETS: the tool

- gitleaks 8.30.1, the current release (ADR-0001), downloaded from its GitHub release into
  `.cache/tools/gitleaks/8.30.1/`, which CI caches.
- `gates/scripts/secrets.ts` pins the SHA-256 of the archive for Linux and macOS, on x64 and arm64,
  copied from the release's `gitleaks_8.30.1_checksums.txt` and checked against the digests GitHub
  lists for each asset. The archive is checked every run, cached or not; one that doesn't match is
  deleted and the gate fails. The binary is extracted from the checked archive every run.
- Any other system fails the gate with that reason.

### 2. G-SECRETS: what is scanned

- **A pull request:** every commit from its base to the commit CI checks out.
- **A push to `master`:** the commits it added. A push that creates a branch has no earlier commit,
  so the whole history is scanned.
- **Outside CI:** the commits since the branch left `master`.
- **Uncommitted changes and new files** (not ignored by git) are scanned as one extra commit that
  exists only for the scan: no branch, index or file changes. So a self-test patch that G-SELF
  applies to the working tree (S0.8) is caught, and so is a key in a file not yet committed.
- History counts: a secret committed and removed in a later commit still fails the gate.
- **Consequence:** the patch's red CI run can't be a temporary commit on this PR, as for other
  gates, because the PR would stay red after the revert. It ran on a separate draft PR, closed
  afterwards (see the PR's evidence).

### 3. G-SECRETS: exceptions live only in `gates/gitleaks.toml`

- gitleaks' default rules (`useDefault`), plus two allowlists:
  - `gates/selftest/`, whose patches hold fake secrets on purpose (as `docs/plan.md` says);
  - **the five Ed25519 secret keys published in RFC 8032 §7.1**, and only in
    `tests/kat/vectors/ed25519-rfc8032.json` (both conditions must hold). They are G-KAT's
    known-answer vectors from S0.3a, and gitleaks reports them as `generic-api-key`. Matching the
    five exact values, not the whole folder, keeps any other key in that folder a finding. This
    goes beyond `docs/plan.md`'s "only `gates/selftest/`" (see the PR's Spec conflicts).
- Every other way to allow a finding is switched off: `--config` (so no `.gitleaks.toml` and no
  `GITLEAKS_CONFIG` is read; `GITLEAKS_*` variables are removed), `--ignore-gitleaks-allow`, and a
  `.gitleaksignore` path that holds no file. gitleaks 8.30.1 still reads a `.gitleaksignore` at
  the repository's root, so the gate fails while one exists.
- **Secrets are never printed.** gitleaks runs with `--redact`, and the gate reports file, line,
  rule and commit only.

### 4. G-DEPS: two checks now, the license check later

`gates/scripts/deps.ts` holds the two checks that don't depend on the open question. They are
tested, but not yet a gate: the license check, the command line and the manifest follow once the
owner has decided.

- **Audit:** `pnpm audit --json` over every dependency, production and development. The gate reads
  the advisories itself and fails on any `high` or `critical`. Today there are none (6 moderate,
  all in development tools). It fails if pnpm gives no report, for example when the registry is
  unreachable, so a network failure is never a pass.
- **Audit exceptions are refused.** pnpm drops advisories listed under `auditConfig`
  (`ignoreCves`, `ignoreGhsas`) from its report, and `pnpm config get` doesn't show them (checked
  with pnpm 12.23.0). So the gate fails if `package.json` (`pnpm.auditConfig`),
  `pnpm-workspace.yaml` (`auditConfig`) or `.npmrc` sets any, and removes `npm_config_*audit*`
  and `pnpm_config_*audit*` variables from pnpm's environment.
- **ADR naming (P9):** every package in `dependencies`, `devDependencies`,
  `optionalDependencies` and `peerDependencies` must appear in backticks, as `` `name` ``, in an
  ADR (`docs/adr/NNNN-*.md`). All 22 packages pass.

### 5. G-DEPS: the open license question

§6.1 allows LGPL-3.0 and MPL-2.0 only for packages "reached only through devDependencies and
absent from the build output", and fails them "in a production dependency's tree". Astro, which
§4.1 requires, is in `dependencies`, and its tree holds `lightningcss` (MPL-2.0) and
`@img/sharp-libvips-*` (LGPL-3.0-or-later). Both run only at build time. So the check as written
fails on the framework itself.

On 2026-11-29 the owner chose to decide this later, and already allowed:

| License | Where | Packages today |
|---|---|---|
| BlueOak-1.0.0 | anywhere | `lru-cache`, `sax`, `glob`, `minimatch` and others |
| PSF-2.0 | tools only | `argparse` |
| CC-BY-4.0 | tools only | `caniuse-lite` |
| FSL-1.1-Apache-2.0 | tools only | `sentry`, through Lighthouse 13.6.0 (ADR-0010) |

The owner added that a dependency's own dependencies shouldn't be the project's concern. Checking
direct dependencies only would also settle the Astro question, but it contradicts §6.1's
"production dependency's tree", so it needs a `spec-change`.

### 6. Dependencies

No new npm package. gitleaks 8.30.1 is a binary (MIT), named in ADR-0001.

## Consequences

- A secret anywhere in a change's history fails the gauntlet until that history is rewritten.
- A new published test vector holding a key needs a `gate-change` PR that adds its exact value.
- Until the license rule is decided, G-DEPS is not part of the gauntlet.
