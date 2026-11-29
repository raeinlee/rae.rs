# ADR-0012: Secrets and dependencies

- Status: Proposed in the S0.5c PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.5c (`m0/s0.5c-supply-chain`)

## Context

S0.5c adds two gates (§6.1):

- G-SECRETS: gitleaks finds 0 secrets. `docs/plan.md`: a pinned version with a verified checksum,
  run over the PR's commits, with an allowlist that covers only `gates/selftest/`. ADR-0005 adds
  that gitleaks should run with `--ignore-gitleaks-allow`.
- G-DEPS (§6.1, v0.7.1): 0 high or critical vulnerabilities in any package; every package whose
  code reaches visitors (what client-side code imports, and the packages they bring with them)
  has a license on the allowlist in `gates/licenses.json`; licenses of build and test tools are
  reported but don't fail the gate; and every package in `package.json` is named in an ADR (P9).
  v0.7.1 replaced v0.7's rule, which failed on Astro's own build-time packages (see §5).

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

### 4. G-DEPS: audit and ADR naming

- **Audit:** `pnpm audit --json` over every dependency, production and development, because a
  compromised build tool can tamper with what ships. The gate reads the advisories itself and
  fails on any `high` or `critical`. Today there are none (6 moderate, all in development tools).
  It fails if pnpm gives no report, for example when the registry is unreachable, so a network
  failure is never a pass.
- **Audit exceptions are refused.** pnpm drops advisories listed under `auditConfig`
  (`ignoreCves`, `ignoreGhsas`) from its report, and `pnpm config get` doesn't show them (checked
  with pnpm 12.23.0). So the gate fails if `package.json` (`pnpm.auditConfig`),
  `pnpm-workspace.yaml` (`auditConfig`) or `.npmrc` sets any, and removes `npm_config_*audit*`
  and `pnpm_config_*audit*` variables from pnpm's environment.
- **ADR naming (P9):** every package in `dependencies`, `devDependencies`,
  `optionalDependencies` and `peerDependencies` must appear in backticks, as `` `name` ``, in an
  ADR (`docs/adr/NNNN-*.md`). All 22 packages pass.

### 5. G-DEPS: licenses, only for what reaches visitors

v0.7 allowed LGPL-3.0 and MPL-2.0 only for packages "reached only through devDependencies".
Astro is in `dependencies`, and its tree holds `lightningcss` (MPL-2.0) and
`@img/sharp-libvips-*` (LGPL-3.0-or-later), which run only at build time. The owner decided on
2026-11-29 that licenses matter only for code that reaches visitors, and whitepaper v0.7.1 says
so. `gates/scripts/licenses.ts` finds that code:

- **What client-side code imports.** Every `<script>` element in an `.astro` file under `src/`
  that Astro bundles: not `is:inline`, and not a data type such as JSON-LD. Its imports, and those
  of every local module it reaches under `src/`, are followed with TypeScript's
  `preProcessFile`. A bare import names a package; `astro:…` modules count as `astro`; `node:`
  modules can't run in a browser and are skipped. Frontmatter runs at build time, so its imports
  never count.
- **Framework islands fail the gate.** A `client:` directive (in `.astro` or `.mdx`) loads a
  framework component that G-DEPS can't follow. §4.5 makes islands plain TypeScript; a framework
  would need its ADR and a `gate-change` that teaches G-DEPS to follow it.
- **And everything they bring with them,** from `pnpm-lock.yaml`'s dependency graph, optional
  dependencies included, because a bundler copies them into the page. A client import that
  `package.json` doesn't list fails the gate.
- **Each of those packages** must have a license that `gates/licenses.json` allows, read as an
  SPDX expression (`OR`, `AND`, `WITH`, parentheses), from `pnpm licenses list --json`. A package
  with no license pnpm can report fails.
- **`gates/licenses.json`:** `shipped` lists MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0,
  0BSD and BlueOak-1.0.0. OFL-1.1 (fonts) and CC0-1.0 or Unlicense (data) are allowed only for the
  packages the file names in `fonts` and `data`; today none. A new license or package there is a
  `gate-change` to that one file.
- **Tool licenses are reported, not gated:** the gate prints how many tool packages carry each
  license. Today: 754 tool packages, among them LGPL-3.0-or-later 1, MPL-2.0 5,
  FSL-1.1-Apache-2.0 1, CC-BY-4.0 1 and PSF-2.0 1, the ones the owner looked at on 2026-11-29.
- **Today nothing ships:** the hello-world pages have no client script, so 0 packages are checked.

### 6. Self-test patches (stand-ins)

- **G-SECRETS:** a new script with a fake API key (random text) written into it.
- **G-DEPS, shipped license:** a client script on `/` imports `@axe-core/playwright`, so its
  MPL-2.0 code, and `axe-core`'s, ships to visitors. The page still builds.
- **G-DEPS, ADR naming:** `package.json` gains picocolors, which no ADR names. (This ADR writes
  its name without backticks on purpose: in backticks, it would name it and defeat the patch.)

### 7. Dependencies

No new npm package. gitleaks 8.30.1 is a binary (MIT), named in ADR-0001.

## Consequences

- A secret anywhere in a change's history fails the gauntlet until that history is rewritten.
- A new published test vector holding a key needs a `gate-change` PR that adds its exact value.
- Client code can't ship an LGPL, MPL or other non-allowlisted package, however deep in the tree.
  Build and test tools can use any license; their licenses show in the gate report.
- `pnpm exec` installs dependencies first when `package.json` has changed (pnpm 12), so applying
  the ADR-naming self-test patch also rewrites `pnpm-lock.yaml` and `node_modules`.
