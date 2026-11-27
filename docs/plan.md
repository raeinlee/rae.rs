# M0 plan: the gauntlet

Source: `docs/whitepaper.md` v0.4. This file records current state and has the lowest
authority (§0.8). Feature files and gates win, then the whitepaper.
Requirement IDs come from `docs/requirements.yml` (51 IDs). Gate IDs come from §6.1 (29 gates).

## Status

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S0.1 Scaffold, script contract, CI | `m0/s0.1-scaffold` | G-TYPE, G-LINT | planned |
| S0.2 Traceability and source scanners | `m0/s0.2-trace-gates` | G-TRACE, G-CODESIZE, G-SUPPRESS | planned |
| S0.3 Unit, property, KAT, coverage, mutation, golden | `m0/s0.3-unit-gates` | G-UNIT, G-KAT, G-COV, G-MUT, G-GOLD | planned |
| S0.4 Acceptance on hello world | `m0/s0.4-acceptance-gates` | G-BDD, G-A11Y, G-VIS, G-NOJS | planned |
| S0.5a Build-output gates | `m0/s0.5a-build-output-gates` | G-LH, G-JS, G-HTML, G-LINK, G-REDACT | planned |
| S0.5b Supply chain | `m0/s0.5b-supply-chain-gates` | G-SECRETS, G-DEPS | planned |
| S0.6 Ratchet, ownership, PR rules | `m0/s0.6-ratchet-ownership` | G-RATCHET, G-HUMAN | planned |
| S0.7 Gate report | `m0/s0.7-gate-report` | none | planned |
| S0.8 Gate self-tests and schedules | `m0/s0.8-selftest` | G-SELF | planned |
| S0.9 Hosting, security headers, reproducible build | `m0/s0.9-hosting` | G-HEADERS, G-REPRO | planned |
| S0.10 Agent harness guidance | `m0/s0.10-harness-guidance` | none | planned |

Slices run in this order. Each is one branch and one PR (P7, CLAUDE.md). S0.5 is split in two
because seven gates do not fit the 400-line target (see Assumptions).

### M0 exit criteria (§8) and where they are met

| Exit criterion | Met by |
|---|---|
| CI is green on hello world | Every slice ends green; the hello-world page lands in S0.4 |
| Every G-SELF patch fails CI | Each gate's slice ships its patch; S0.8 runs them all, nightly and on `gate-change` PRs |
| The Stop hook blocks a deliberate type error and a deliberate lint error | S0.1 (evidence in the PR), S0.10 (automated scenarios) |
| The owner has received the first gate report with a preview link | S0.7 (report), S0.9 (preview) |

## Design rules for M0

1. **Slices only add files.** Owner-controlled files lock once they are on `master` (§2.4).
   No slice edits a file under `gates/`, `.github/`, `features/`, `.claude/` or `CODEOWNERS`
   that an earlier slice merged. Every shared structure is therefore designed for the final
   site when it is created.
2. **One manifest per gate.** Each gate is declared by one file in `gates/gauntlet/` that
   holds its CI order and command. `pnpm gauntlet` and the single CI job (created in S0.1)
   run every manifest in order and write `reports/gates/<id>.json`. A new gate is a new file,
   and the CI workflow never needs to change (ADR-0002).
3. **A gate's self-test is its failing test.** Each gate's slice first adds a known-bad patch to
   `gates/selftest/` and shows that it slips through. The slice then builds the gate until the
   patch is caught (P1, P3). Patch names say which gate must catch them, a convention fixed in
   ADR-0002. Patches add new files where they can, so they keep applying as the code grows.
4. **Feature files lock on merge.** M0 scenarios describe behavior that stays true after M1
   replaces the hello-world page.
5. **No owner words.** M0 pages show only mock copy from `src/content/_mock/site.yml`
   (`mock: true`). Tests read expected strings from that file or assert on structure (§2.3).

## Slices

### S0.1 Scaffold, script contract and CI

- **Gates:** G-TYPE, G-LINT
- **R-IDs:** none
- **Adds:**
  - `package.json` with pinned pnpm and Node LTS, and the scripts `fix`, `lint` and `typecheck`
    (§6.7), plus `build`, `test` and `gauntlet`. `test` runs Vitest as a plain runner; its gates
    come in S0.3. Also `pnpm-lock.yaml`.
  - `astro.config.mjs` (static output); `tsconfig.json` with `strict`,
    `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; `src/pages/index.astro`
    (a placeholder with no copy).
  - `biome.json` with `noExplicitAny`, `noNonNullAssertion`, `noFocusedTests`, `noSkippedTests`
    and cognitive complexity ≤ 10. Warnings fail.
  - `vitest.config.ts`.
  - `gates/run.mjs` (the gauntlet runner), `gates/gauntlet/` manifests for G-TYPE and G-LINT.
  - `.github/workflows/gauntlet.yml`: runs on PRs and on pushes to `master`. One job, full
    history, `pnpm gauntlet`, then uploads `reports/`.
  - `docs/adr/0001-stack.md`: every §4.1 tool at an exact version, checked against current
    documentation (§0.7).
  - `docs/adr/0002-gauntlet.md`: the design rules above, the manifest, report and patch-name
    formats, and how gate-defining tool settings are pinned (see Assumptions).
- **Feature files:** none. Stop-hook scenarios land in S0.10, once BDD exists.
- **Self-test patches:** G-LINT: add a test with `.skip` (§6.4). G-TYPE: add a file with a type
  error (stand-in).
- **Exit criteria:**
  - On a clean clone, `pnpm install`, `fix`, `lint`, `typecheck` and `build` all pass.
  - The Stop hook blocks a deliberate type error and a deliberate lint error, then lets the
    turn end once they are fixed. The hook output is in the PR.
  - CI runs G-TYPE and G-LINT and is green. Both patches turn the gauntlet red (run links in
    the PR).

### S0.2 Traceability and source scanners

- **Gates:** G-TRACE, G-CODESIZE, G-SUPPRESS
- **R-IDs:** none. G-TRACE reads all 51.
- **Uses:** `docs/requirements.yml` and ADR-0003 from the planning PR. Both are read-only here,
  because the file is locked.
- **Adds:**
  - `gates/thresholds.json`: every numeric threshold in §3.5 and §6.1 (code size, complexity,
    property runs, coverage, mutation per area, visual diff, Lighthouse, JS budgets, benchmark),
    plus `trace.enforcedMilestones: ["M0"]`. It is complete now because it locks on merge.
  - `scripts/gates/trace.ts`, `codesize.ts` and `suppress.ts`, with tests in `tests/unit/gates/`.
  - `gates/gauntlet/` manifests for the three gates.
- **Feature files:** none.
- **Self-test patches:** G-TRACE: add a requirement with `milestone: M0` and no scenario
  (§6.4). G-SUPPRESS: add `@ts-ignore` without an ADR reference (§6.4). G-CODESIZE: add a
  41-line function under `src/lib/` (stand-in).
- **Exit criteria:**
  - G-TRACE behaves as ADR-0003 says and reports 0/51 covered.
  - G-CODESIZE reads its limits from `thresholds.json`.
  - G-SUPPRESS covers `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, every `biome-ignore`
    form, `v8`/`c8`/`istanbul` ignore comments and `stryker disable` comments.
  - Each patch makes its gate fail. The script tests pass locally; CI runs them from S0.3.

### S0.3 Unit, property, known-answer, coverage, mutation and golden tests

- **Gates:** G-UNIT, G-KAT, G-COV, G-MUT, G-GOLD
- **R-IDs:** none
- **Adds:**
  - A sample library, written test first, that later milestones reuse:
    - `src/lib/crypto/hex.ts`: bytes to and from hex.
    - `src/lib/crypto/hash.ts`: SHA-256 to hex through `@noble/hashes`.
    - `src/lib/chain/pow.ts`: leading-zero-bit count and the difficulty check.
    - `src/lib/crypto/bits.ts`: the hash bits as a grid of text, most significant bit first
      (the §4.4.4 text form).
  - Tests:
    - `tests/unit/` and `tests/property/` (`fast-check`; run counts come from `thresholds.json`).
    - `tests/kat/` with NIST CAVP SHA-256 short-message vectors, and RFC 8032 §7.1 Ed25519
      vectors run against `@noble/curves`.
    - `tests/golden/`: bit-grid snapshots.
  - V8 coverage with thresholds from `thresholds.json` and the repo-wide scope fixed now.
  - `gates/stryker.config.json` (mutates `src/lib/**`) and `gates/equivalent-mutants.md`
    (format only, no entries).
  - `scripts/gates/mutation-score.ts` (scores per area).
  - `scripts/gates/snapshots.ts`: a changed snapshot needs the `snapshot-update` label and a
    one-line reason per snapshot in the PR body.
  - The scripts `test:mut` and `test:fast` (§6.7: unit tests related to changed files, under
    30 s). Manifests for the five gates.
- **Feature files:** none. This is library code with nothing a visitor sees; the tests are the
  spec.
- **Self-test patches:**
  - §6.4: G-UNIT: change `<` to `<=` in the proof-of-work check. G-MUT: delete the
    assertions from the proof-of-work tests.
  - Stand-ins: G-KAT: the SHA-256 wrapper hashes a trimmed input. G-COV: an untested branch
    in `src/lib/`. G-GOLD: `Math.random()` in the bit grid.
- **Exit criteria:**
  - The red commit is in the history.
  - Property tests run at least 1,000 cases in CI.
  - Coverage on `src/lib/**` is at least 98% for lines, branches and functions, and at least
    90% repo-wide.
  - The mutation score for `crypto` and `chain` is at least 90. PRs run it incrementally, with
    the incremental state cached between runs.
  - SHA-256 and Ed25519 known-answer tests pass.
  - A snapshot change without the label fails, and every `stryker disable` has an entry in
    `equivalent-mutants.md`.
  - `test:fast` takes under 30 s.
  - Each patch makes its gate fail.

### S0.4 Acceptance, accessibility, visual and no-JS checks on hello world

- **Gates:** G-BDD, G-A11Y, G-VIS, G-NOJS
- **R-IDs tagged early** (G-TRACE enforces them when M1 closes): R-CNT-02, R-CNT-09, R-NFR-04
- **Adds:**
  - The hello-world page, `src/pages/index.astro` and `src/pages/404.astro`, with `lang`, a
    title, a main landmark and a heading. All text comes from `src/content/_mock/site.yml`
    through a minimal loader (`src/lib/content/site.ts`), and the footer carries the mock marker.
  - `playwright.config.ts`: Chromium, WebKit and Firefox against the built site, served by a
    local static server that answers unknown addresses with the 404 page and status 404 (ADR).
    S0.9 switches it to `wrangler dev` with the deploy config.
  - `tests/bdd/steps/`.
  - `tests/e2e/a11y.spec.ts`: axe on every route, in light and dark, at 375 and 1280 px.
  - `tests/e2e/visual.spec.ts`, with baselines generated in the CI container.
  - `tests/e2e/nojs.spec.ts`.
  - `scripts/routes.ts`: finds routes in `dist/`.
  - The `test:bdd` script and manifests.
- **Feature files:** `features/site/baseline.feature`
  - `@R-CNT-09` Scenario: The home page shows its main content without JavaScript
  - `@R-NFR-04` Scenario: Pinch zoom is never disabled
  - `@R-CNT-02` Scenario: An unknown address answers with status 404
- **Self-test patches:**
  - §6.4: G-A11Y: add an `<img>` without `alt`.
  - Stand-ins: G-BDD: the home page renders an empty main. G-VIS: change a color.
    G-NOJS: the home content is rendered only by client JS.
- **Exit criteria:**
  - The scenarios pass in all three engines.
  - axe finds 0 violations on every route, in both themes, at both widths.
  - Visual baselines are committed under the snapshot rule, with a pixel difference of at
    most 0.1%.
  - G-TRACE reports 3/51.
  - Each patch makes its gate fail.

### S0.5a Build-output gates

- **Gates:** G-LH, G-JS, G-HTML, G-LINK, G-REDACT
- **R-IDs:** none. R-NFR-01, R-NFR-02 and R-CNT-08 get their scenarios with the M1 pages.
- **Adds:**
  - `gates/lighthouserc.json`: R-NFR-01 assertions for `/`, one post, `/work/`, `/chain/` and
    404. Routes not yet in `dist/` are skipped and listed in the report.
  - `gates/size-limit.json`: R-NFR-02 budgets by page type, with each route's JS measured
    from `dist/`.
  - `gates/htmlvalidate.json`; linkinator checks internal links only on PRs.
  - `scripts/gates/redact.ts`: collects the org names whose `orgVisibility` is `redacted`
    (the default, D-10) from real and mock work entries, and searches every file in `dist/`,
    source maps included.
  - `src/content/_mock/work/<slug>.md`: one mock work entry (`mock: true`) with a fictional
    redacted org, so G-REDACT has something to find.
  - Manifests.
- **Feature files:** none.
- **Self-test patches:**
  - §6.4: G-REDACT: put the mock redacted org name into a page.
  - Stand-ins: G-JS: a client script on `/` imports a 50 KB dependency (stands in for the
    hero-island patch). G-LH: a large render-blocking script. G-HTML: a duplicate `id`.
    G-LINK: a link to a missing page.
- **Exit criteria:** all five pass on hello world, the report names the Lighthouse routes it
  skipped, and each patch makes its gate fail.

### S0.5b Supply chain

- **Gates:** G-SECRETS, G-DEPS
- **R-IDs:** none
- **Adds:**
  - gitleaks at a pinned version with a verified checksum, run over the PR's commits. Its
    allowlist covers only `gates/selftest/`.
  - `scripts/gates/deps.ts`:
    - `pnpm audit` finds 0 high or critical vulnerabilities.
    - Licenses are checked against `gates/licenses.json`: MIT, ISC, BSD, Apache-2.0, 0BSD, OFL
      for fonts, and public domain or CC0 for data.
    - Every package in `package.json` is named in an ADR.
  - Tests and manifests.
- **Feature files:** none. The header checks that §8 lists under S0.5 move to S0.9, with the
  deploy config they test.
- **Self-test patches** (stand-ins): G-SECRETS: commit a fake API key. G-DEPS: add a
  dependency that no ADR names.
- **Exit criteria:** both gates pass, and each patch makes its gate fail.

### S0.6 Ratchet, ownership and PR rules

- **Gates:** G-RATCHET, G-HUMAN
- **R-IDs:** none
- **Adds:**
  - `scripts/gates/ratchet.ts`:
    - No value in `thresholds.json` is below `master`'s, and `trace.enforcedMilestones` only
      grows.
    - Measured coverage and mutation scores are not below `master`'s latest recorded scores,
      taken from `master`'s CI artifacts (ADR).
  - `scripts/gates/human.ts`: no commit in the PR that carries a Claude co-author trailer or
    another agent signature touches `src/content/**` outside `_mock/`, or `ledger/genesis.txt`.
  - `scripts/gates/labels.ts` (the §6.3 label rules): `snapshot-update`, `spec-change` and
    `gate-change` PRs may each contain only their own kind of change.
  - `CODEOWNERS` with the §6.3 list; `src/content/_mock/` is left without an owner.
  - `.github/pull_request_template.md` (Appendix C).
  - `docs/ops/branch-protection.md`: the owner's steps for `master` (required gauntlet check,
    code-owner review, linear history, no force pushes) and the three labels to create.
  - Tests and manifests.
- **Feature files:** none.
- **Self-test patches:** G-RATCHET: lower a coverage threshold (§6.4). G-HUMAN: an
  agent-signed commit adds `src/content/posts/<slug>.md` (stand-in).
- **Exit criteria:** both gates and the label check pass, and each patch makes its gate fail.
  The owner then turns on branch protection (owner action, per SETUP.md §6).

### S0.7 Gate report

- **Gates:** none. This is the §6.5 aggregator.
- **R-IDs:** none
- **Adds:**
  - `scripts/gate-report.ts`: renders `reports/gates/*.json` in the §6.5 format:
    - the overall result and gate count;
    - each gate's value and its change against `master`;
    - the top 10 surviving mutants;
    - traceability as x/51;
    - visual diffs and the preview link.
  - `.github/workflows/gate-report.yml`: when the `gauntlet` workflow finishes, and again when
    Cloudflare's build check on the PR completes, creates or updates a single comment on the
    PR. The preview link is read from Cloudflare's PR comment or check run. It is the only
    workflow allowed to write to PRs.
  - Tests with fixture reports and a golden Markdown output.
- **Feature files:** none.
- **Self-test patches:** none (not a gate). Golden tests check its output.
- **Exit criteria:**
  - Each PR has one comment, updated on every push.
  - A failing gate shows as FAIL, by name.
  - The gate count equals the number of manifests in `gates/gauntlet/`.
  - The preview line says "not configured" until S0.9.

### S0.8 Gate self-tests and schedules

- **Gates:** G-SELF
- **R-IDs:** none
- **Adds:**
  - `scripts/gates/selftest.ts`: for each patch in `gates/selftest/`, works in a fresh
    worktree:
    1. Apply the patch.
    2. Commit it with an agent co-author trailer.
    3. Run the gate or gates the patch names and expect them to fail.
    - A patch that no longer applies counts as a G-SELF failure.
    - So does any gate in `gates/gauntlet/` that has no patch.
  - `.github/workflows/nightly.yml`: the full mutation run and G-SELF every night, plus the
    weekly external-link report, which never blocks.
  - `.github/workflows/gate-selftest.yml`: runs G-SELF on every PR labelled `gate-change`.
  - A manifest.
- **Feature files:** none.
- **Exit criteria:** in one run, all 25 M0 patches make their gates fail (an M0 exit criterion).
  The results appear in the gate report on `gate-change` PRs, and the first nightly run is green.

### S0.9 Hosting, security headers and reproducible build

- **Gates:** G-HEADERS, G-REPRO
- **R-IDs tagged early:** R-NFR-06, R-NFR-08
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration (Workers Builds). Not Pages. GitHub has no deploy workflow and holds no
  Cloudflare secrets.
  - Each push to `master` builds and deploys to production.
  - Each push to any other branch builds a preview. Cloudflare posts the preview URL on the PR,
    as a comment and as a check run, and the gate report (S0.7) links it.
  - Cloudflare builds its own copy of each commit. G-REPRO is what shows that copy matches the
    bytes the gauntlet checked.
- **Adds:**
  - `wrangler.jsonc`:
    - `name`, `compatibility_date`, and `assets` with `directory: "./dist"` and
      `not_found_handling: "404-page"`, which serves `404.html` with status 404.
    - No Worker script (`main`), so every response is a static asset and `_headers` applies
      to all of them.
    - The production branch cannot be set in this file. It is a dashboard setting (see the
      exit criteria).
  - `public/_headers`, which Astro copies into `dist/`. It sets the following on every path:
    a CSP without `unsafe-inline` for scripts, HSTS, `X-Content-Type-Options`,
    `Referrer-Policy` and `Permissions-Policy`.
  - `wrangler` as a pinned dev dependency. Workers Builds uses the version in `package.json`.
  - `scripts/gates/headers.ts` (G-HEADERS, a test on the deploy config):
    - every R-NFR-06 header is set for every path;
    - the CSP has no `unsafe-inline` for scripts;
    - `wrangler.jsonc` still serves `./dist` with no Worker script, because Cloudflare does not
      apply `_headers` to responses a Worker generates.
  - `scripts/gates/repro.ts`: two clean builds in separate directories must be byte-identical,
    with any difference listed file by file.
  - `gates/repro-allowlist.json`: empty; only the owner approves entries.
  - The acceptance tests switch to serving `dist/` with `wrangler dev` and this config, so the
    scenarios see the same headers and 404 handling as Cloudflare.
  - An ADR for hosting (D-5). It records Workers Static Assets through Git integration instead
    of Pages, `SITE_ENV=preview` until launch, and how Cloudflare's build gets the same Node and
    pnpm versions as CI.
  - `docs/ops/hosting.md`: the dashboard steps below.
  - Tests and manifests.
- **Feature files:**
  - `features/site/security-headers.feature`
    - `@R-NFR-06` Scenario: Every page is served with the required security headers
    - `@R-NFR-06` Scenario: The content security policy never allows inline scripts
    - `@R-NFR-06` Scenario: No page sets a cookie or loads a third-party script
  - `features/site/reproducible-build.feature`
    - `@R-NFR-08` Scenario: Two clean builds of the same commit are byte-identical
- **Self-test patches** (stand-ins): G-HEADERS: remove HSTS from `_headers`. G-REPRO: put the
  build time into a page (stand-in for the fingerprint `Math.random()` patch).
- **Exit criteria:**
  - **Dashboard steps the owner does**, also written in `docs/ops/hosting.md`. The slice
    cannot finish until they are done:
    1. On GitHub, install the "Cloudflare Workers & Pages" app with access to this repository,
       then authorize it for your own account. These are two separate steps.
    2. In the Cloudflare dashboard, under Workers & Pages, create a Worker by importing this
       repository. Give it the same name as `name` in `wrangler.jsonc`.
    3. Settings › Build: set the build command to `pnpm build`. Keep the default deploy command
       (`npx wrangler deploy`) and preview command (`npx wrangler preview`).
    4. Settings › Build › Branch control: set the production branch to `master` and tick
       "Enable Preview Builds".
    5. Settings › Build › Build variables and secrets: add `SITE_ENV` = `preview`. It stays
       `preview` until launch (S7.3), because a production build needs your `site.yml`.
    6. Settings › Domains & Routes: keep `workers.dev` and previews on, so the PR comment carries
       a preview URL. Add no custom domain until S7.3.
    7. Add nothing to GitHub's secrets. None are needed.
  - This slice's own PR shows Cloudflare's build check and a preview URL, and the gate report
    links it.
  - A push to `master` deploys, and the production `workers.dev` address serves the
    hello-world page.
  - On the preview, every page carries the R-NFR-06 headers, the 404 page included.
    Cloudflare's docs don't say whether `_headers` applies to 404 responses; if it doesn't, the
    hosting ADR records it.
  - G-HEADERS and G-REPRO pass, and each patch makes its gate fail.
  - G-TRACE reports 5/51.
  - The owner has received the first gate report with a preview link (an M0 exit criterion).

### S0.10 Agent harness guidance

- **Gates:** none. This is the §6.7 guidance layer.
- **R-IDs:** none
- **Adds:**
  - `.claude/rules/crypto.md`, scoped to `src/lib/crypto/**` and `src/lib/chain/**`, carrying
    the §4.4 formats.
  - `.claude/rules/testing.md`, scoped to `tests/**` and `features/**`. It covers: test first;
    no `.skip`, `.only` or `.todo`; the snapshot rule; expected copy read from `site.yml`.
  - `.claude/agents/verifier.md`: the §6.6 QA procedure, run in a fresh context as a black box,
    writing `docs/qa/M<n>.md`.
  - Steps that run `.claude/hooks/stop-gate.sh` against a temporary copy of the repo.
- **Feature files:** `features/harness/stop-hook.feature`
  - `@harness` Scenario: A turn cannot end while there is a type error
  - `@harness` Scenario: A turn cannot end while there is a lint warning
  - `@harness` Scenario: A turn cannot end after a locked file was changed on the branch
  - `@harness` Scenario: A tree that already passed ends the turn without re-running the checks
- **Exit criteria:**
  - The rule-file format has been checked against current Claude Code documentation (§0.7).
  - The scenarios pass.
  - The verifier is ready for the M0 QA run.
  - The owner turns on `test:fast` in `stop-gate.sh` (owner action).

## Coverage check

### Gates (§6.1): 29 total, 26 in M0

| Gate | Slice | Note |
|---|---|---|
| G-TYPE | S0.1 | |
| G-LINT | S0.1 | |
| G-CODESIZE | S0.2 | |
| G-SUPPRESS | S0.2 | |
| G-UNIT | S0.3 | |
| G-KAT | S0.3 | Partial: JCS vectors arrive with the JCS code in S2.1 |
| G-COV | S0.3 | |
| G-MUT | S0.3 | S0.8 schedules the nightly full run |
| G-GOLD | S0.3 | Partial: its M0 target is the bit grid; fingerprints arrive in S2.7, ASCII frames in S3.1 |
| G-BDD | S0.4 | |
| G-TRACE | S0.2 | |
| G-A11Y | S0.4 | |
| G-VIS | S0.4 | "ASCII frozen at frame 0" applies from M3 |
| G-LH | S0.5a | Only `/` and 404 exist in M0; other routes are measured as they appear |
| G-JS | S0.5a | |
| G-HTML | S0.5a | |
| G-LINK | S0.5a | S0.8 schedules the weekly external report |
| G-NOJS | S0.4 | |
| G-CHAIN | **not M0**, S2.4 | There is no ledger and no `chain:verify` before M2 |
| G-MOCK | **not M0**, S1.1 | Needs the R-CNT-10 content model (as §8 says) |
| G-HUMAN | S0.6 | §8 puts it in S1.1; built in M0 per P1 |
| G-REDACT | S0.5a | §8 puts it in S1.6; built in M0 per P1 |
| G-REPRO | S0.9 | |
| G-BENCH | **not M0**, S3.10 | Its pass condition measures the torus, which arrives in S3.2 |
| G-DEPS | S0.5b | |
| G-SECRETS | S0.5b | |
| G-HEADERS | S0.9 | Lands with the deploy config it tests; §8 lists header checks in S0.5 |
| G-RATCHET | S0.6 | |
| G-SELF | S0.8 | |

### Self-test patches (§6.4): 12 total, 8 in M0

| Patch | Caught by | Slice | Target |
|---|---|---|---|
| Add `.skip` to a test | G-LINT | S0.1 | A new test file |
| Lower a coverage threshold | G-RATCHET | S0.6 | `gates/thresholds.json` |
| Delete the assertions from the proof-of-work tests | G-MUT | S0.3 | Tests of `src/lib/chain/pow.ts` |
| Change `<` to `<=` in the proof-of-work check | G-UNIT | S0.3 | `src/lib/chain/pow.ts` |
| Edit block 1 in the production ledger | G-CHAIN | **not M0**, S2.4 | The fixtures ledger until S7.2, then the production ledger |
| Add a 50 KB dependency to the hero island | G-JS | **not M0**, S3.4 | The hero island |
| Add an `<img>` without `alt` | G-A11Y | S0.4 | A new page |
| Put a redacted org name into a page | G-REDACT | S0.5a | A new page, using the mock redacted org |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO | **not M0**, S2.7 | Fingerprint rendering |
| Remove the reduced-motion check | G-BDD | **not M0**, S3.4 | The island loop |
| Add a requirement ID with no scenario | G-TRACE | S0.2 | `docs/requirements.yml` |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS | S0.2 | A new source file |

### Stand-in self-tests (in addition to §6.4)

P1 requires every gate to be proven to fail in M0. These cover the 17 M0 gates that §6.4
doesn't test in M0. With the 8 above, all 25 M0 gates other than G-SELF have a patch.

| Gate | Stand-in patch | Slice |
|---|---|---|
| G-TYPE | A new file with a type error | S0.1 |
| G-CODESIZE | A 41-line function under `src/lib/` | S0.2 |
| G-KAT | The SHA-256 wrapper hashes a trimmed input | S0.3 |
| G-COV | An untested branch in `src/lib/` | S0.3 |
| G-GOLD | `Math.random()` in the bit grid | S0.3 |
| G-BDD | The home page renders an empty main | S0.4 |
| G-VIS | A color change | S0.4 |
| G-NOJS | Home content rendered only by client JS | S0.4 |
| G-LH | A large render-blocking script | S0.5a |
| G-JS | A 50 KB dependency in a client script on `/` | S0.5a |
| G-HTML | A duplicate `id` | S0.5a |
| G-LINK | A link to a missing page | S0.5a |
| G-SECRETS | A fake API key | S0.5b |
| G-DEPS | A dependency that no ADR names | S0.5b |
| G-HUMAN | An agent-signed commit adding a real post | S0.6 |
| G-HEADERS | HSTS removed from `_headers` | S0.9 |
| G-REPRO | The build time written into a page | S0.9 |

### Not assigned to M0

- **Gates:** G-CHAIN (S2.4), G-MOCK (S1.1), G-BENCH (S3.10). What they check doesn't exist in M0.
- **§6.4 patches:**
  - Edit block 1 in the production ledger: S2.4. The production ledger only exists from S7.2.
  - Add a 50 KB dependency to the hero island: S3.4.
  - Use `Math.random()` in fingerprint rendering: S2.7.
  - Remove the reduced-motion check: S3.4.

  Each lands as a new file in `gates/selftest/` in that slice. Stand-ins cover the same gates
  until then.
- **Partial in M0:** G-KAT (JCS vectors in S2.1) and G-GOLD (real targets in S2.7 and S3.1).

## Spec conflicts

### Affecting M0

1. **G-TRACE cannot pass before launch.** §6.1 (binding) requires a scenario for every R-ID,
   and the gate blocks merging. Yet §8 requires CI to be green at the end of M0, when no
   requirement has been delivered.
   - Proposed: scope G-TRACE by milestone (ADR-0003). `requirements.yml` gets a `milestone`
     per R-ID, and `trace.enforcedMilestones` in `thresholds.json` starts at `["M0"]`. The
     owner appends each milestone when it closes.
   - **This needs the owner's decision before merge**, because `requirements.yml` locks on
     merge.
2. **P1 and the M0 exit criteria versus later targets.** P1 (binding) says every gate runs and
   is proven to fail in M0, and §8's exit criteria say every G-SELF patch fails CI. But four
   §6.4 patches and three gates target code that arrives in M2 or M3.
   - §8 itself places G-HUMAN and G-MOCK in S1.1, G-REDACT in S1.6 and G-BENCH in S3.10.
   - Followed P1 where possible: G-HUMAN and G-REDACT are built in M0, and stand-in patches
     prove every M0 gate.
   - G-CHAIN, G-MOCK, G-BENCH and the four patches land with their targets (see Coverage check).
3. **`gates/thresholds.json` placement.** §8 lists it under S0.6, but it locks on merge, and
   S0.2 and S0.3 need its values. It is created complete in S0.2, and S0.6 keeps the ratchet.
4. **`test:fast`.** §6.7 (binding) says "from S0.3"; §8 lists it under S0.10. Followed §6.7.
5. **Security headers.** §8 lists header checks under S0.5 and security headers under S7.3,
   but G-HEADERS is a PR gate. At the owner's direction (2026-11-28), the headers and their
   gate ship with the deploy config in S0.9, and S7.3 re-checks them on the production domain.
6. **When `requirements.yml` locks.** §0.6 says it is owner-controlled "after M0"; §2.4 and the
   hooks lock it as soon as it is on `master`. Followed §2.4, so S0.2 reads it and does not
   create it, unlike §8 S0.2.
7. **The §6.5 example counts.** It shows "27/27" gates and "49/49" requirements. §6.1 has 29
   gates and §3 has 51 R-IDs; the example seems to predate v0.3. The report will use the real
   counts.
8. **"Edit block 1 in the production ledger"** (§6.4). R-CRY-03 says there is no production
   ledger before S7.2; pre-launch builds use `ledger/fixtures/chain.json`. The patch targets
   the fixtures ledger from S2.4 and is retargeted in S7.2.
9. **Hosting product.** D-5's default and §4.1 name Cloudflare Pages. The owner chose
   Cloudflare Workers Static Assets, deployed through Cloudflare's Git integration
   (2026-11-28). The S0.9 ADR records the choice, and the whitepaper needs a `spec-change` PR
   to match.

### Later milestones (recorded now)

10. **Literal copy in specs versus §2.3.** The §7 seeds and R-CRY-08, R-CRY-16, R-ASC-08 and
   R-CNT-03 quote visitor-facing text, for example "404 · 𝒪, the point at infinity" and
   "amended 1 time". §2.3 says all copy lives in `site.yml` and tests never hard-code it.
   Proposed: the steps read the expected text from `site.yml`. (M2, M3)
11. **R-ASC-09 versus G-BENCH.** R-ASC-09 requires a median of 4 ms or less, but G-BENCH only
    fails above 8 ms and warns above 4 ms. The gate wins, so 4 ms is a target. (M3)
12. **G-MOCK before launch.** R-CNT-10 makes production builds fail without the owner's
    `site.yml`. So until the owner writes it, G-MOCK has no successful production build to scan.
    To be resolved by ADR in S1.1. (M1)

## Assumptions

Each assumption has its ADR, or the slice where its ADR will be written.

- **Requirements schema and G-TRACE scope** (ADR-0003, in this PR): the fields are `id`,
  `title`, `summary` and `milestone`.
  - Milestones come from §8. NFRs, which §8 doesn't place, are M1, R-NFR-06 included.
  - No R-ID is M0.
  - G-TRACE only checks tags shaped like `@R-…`. Other tags, such as `@harness`, are free.
- **Additive slices, gate manifests and a single CI job**, with results in `reports/gates/`
  (ADR-0002, S0.1).
- **Gate-defining tool settings are pinned.** §6.3 doesn't protect `package.json`,
  `tsconfig.json`, `biome.json` or the Vitest and Playwright configs, so an agent could weaken a
  gate there without touching a locked file. The strict TS flags, Biome rules, coverage scope
  and browser list live in `gates/` or are checked against it (ADR-0002, S0.1).
- **ADR-0001 pre-approves every §4.1 dependency** (P9, G-DEPS). Anything else needs its own ADR.
- **The sample library is hex, SHA-256, a proof-of-work check and a bit grid** (ADR in S0.3),
  not hex alone. This gives three §6.4 patches a real target in M0, and M2 reuses the code
  instead of throwing it away.
- **S0.5 is split into S0.5a and S0.5b.** §8's S0.5 lists seven tools, which would far exceed
  P7's 400-line target. Its header checks now land in S0.9.
- **G-SUPPRESS also covers coverage and mutation suppressions** (`v8`/`c8`/`istanbul` ignore,
  `stryker disable`). Otherwise they would silently widen excludes, which §2.4 forbids (S0.2).
- **G-COV's "whole repo" means the TypeScript under `src/` and `scripts/`**, excluding tests,
  config and generated files. It is fixed in S0.3, because excludes may never widen later.
- **G-LH and G-JS measure the routes that exist in `dist/`.** The report lists the routes they
  skipped, so missing routes are visible (S0.5a).
- **Visual baselines are generated in CI's Linux container**, not on a developer's machine (S0.4).
- **Acceptance tests serve `dist/` the way Cloudflare does.** From S0.4, a static server with a
  404 page; from S0.9, `wrangler dev` with the deploy config (ADRs in S0.4 and S0.9).
- **The ratchet's measured baselines come from `master`'s CI artifacts** (ADR in S0.6).
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration, with no GitHub secrets (the owner's direction). Every build uses
  `SITE_ENV=preview` until launch, because production builds need the owner's `site.yml`.
  Cloudflare builds its own copy of each commit, so G-REPRO is what ties the deployed bytes to
  the ones the gauntlet checked (ADR in S0.9).
- **M0 copy is mock only** (`src/content/_mock/site.yml`). The full fallback and production
  rules (R-CNT-10) and G-MOCK arrive in S1.1.
- **Vitest arrives in S0.1 as a plain runner** so that S0.2 can work test first. Until G-UNIT
  lands in S0.3, S0.2's tests run locally only.
