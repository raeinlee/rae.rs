# M0 plan: the gauntlet

Source: `docs/whitepaper.md` v0.5 and the owner's decisions of 2026-11-28 (below). This file
records current state and has the lowest authority (§0.8): feature files and gates win, then the
whitepaper. Where an owner decision differs from v0.5, the difference is listed under
"Spec conflicts", and "Proposed spec changes" gives the text for the owner's v0.6 `spec-change` PR.
Four decisions (OD-1, OD-2, OD-3, OD-6) contradict v0.5 text, two of them in binding sections, so
**no slice starts until that PR merges** (§0.8). Until then, the decisions are proposals.
Requirement IDs come from `docs/requirements.yml` (51 IDs). Gate IDs come from §6.1 (29 gates).

## Owner decisions (2026-11-28)

The owner approved these after the M0 plan audit. Each needs whitepaper text (see
"Proposed spec changes").

| # | Decision | Effect on this plan |
|---|---|---|
| OD-1 | Gate logic lives in `gates/scripts/`, and its tests in `gates/tests/`. Both are owner-controlled with the rest of `gates/`. | Every gate script, the route finder, the gate report and the ratchet live there. `scripts/` keeps only the later `chain:*` and `globe:bitmask` tools. |
| OD-2 | One required check, `gauntlet`. It runs every gate and fails if any blocking gate fails. The gate report shows each gate. | The runner never stops at the first failure. G-SELF runs inside the same check. |
| OD-3 | Gates whose target doesn't exist in M0 (G-CHAIN, G-MOCK, G-BENCH) land with their target, each with its self-test patch in the same slice. | M0 builds and proves 26 gates. The other 3 are assigned under "Coverage check". |
| OD-4 | Security headers on the 404 page are a hard requirement. | If Cloudflare doesn't apply `_headers` to the 404 response, S0.9a stops and the owner decides. No ADR can waive it. |
| OD-5 | Every string a visitor reads or hears comes from `site.yml`, accessible labels included (for example the fingerprint's `aria-label`). Golden tests render with the mock `site.yml`. | Mostly M1 to M5. In M0, the hello-world page, its 404 and the mock marker read from `src/content/_mock/site.yml`. |
| OD-6 | A requirement's `milestone` is the milestone by whose close at least one scenario is tagged with it (ADR-0003). At each milestone, the verifier checks that parts delivered later get their own scenarios. | The verifier's instructions (S0.10) carry the check, and S0.11 runs it for M0. |

## Status

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S0.1 Scaffold, script contract, CI | `m0/s0.1-scaffold` | G-TYPE, G-LINT | planned |
| S0.2a Traceability and thresholds | `m0/s0.2a-trace` | G-TRACE | planned |
| S0.2b Source scanners | `m0/s0.2b-source-scanners` | G-CODESIZE, G-SUPPRESS | planned |
| S0.3a Sample library, unit, known-answer and coverage tests | `m0/s0.3a-unit-gates` | G-UNIT, G-KAT, G-COV | planned |
| S0.3b Mutation and golden tests | `m0/s0.3b-mutation-golden` | G-MUT, G-GOLD | planned |
| S0.4a Acceptance and no-JS on hello world | `m0/s0.4a-acceptance` | G-BDD, G-NOJS | planned |
| S0.4b Accessibility and visual regression | `m0/s0.4b-a11y-visual` | G-A11Y, G-VIS | planned |
| S0.5a Lighthouse and JS budgets | `m0/s0.5a-perf-budgets` | G-LH, G-JS | planned |
| S0.5b HTML, links and redaction | `m0/s0.5b-build-output` | G-HTML, G-LINK, G-REDACT | planned |
| S0.5c Supply chain | `m0/s0.5c-supply-chain` | G-SECRETS, G-DEPS | planned |
| S0.6a Ratchet and label rules | `m0/s0.6a-ratchet` | G-RATCHET | planned |
| S0.6b Ownership and human content | `m0/s0.6b-ownership` | G-HUMAN | planned |
| S0.7 Gate report | `m0/s0.7-gate-report` | none | planned |
| S0.8 Gate self-tests and schedules | `m0/s0.8-selftest` | G-SELF | planned |
| S0.9a Hosting and security headers | `m0/s0.9a-hosting` | G-HEADERS | planned |
| S0.9b Reproducible build | `m0/s0.9b-repro` | G-REPRO | planned |
| S0.10 Agent harness guidance | `m0/s0.10-harness-guidance` | none | planned |
| S0.11 M0 QA run | `m0/s0.11-qa` | none | planned |

Slices run in this order. Each is one branch and one PR (P7, CLAUDE.md). §8's S0.2 to S0.6 and
S0.9 are split so each PR stays near P7's 400-line target (see Assumptions). Sizes are
estimates: a slice that grows past the target is split again before its PR opens.

### M0 exit criteria (§8) and where they are met

| Exit criterion | Met by | Evidence |
|---|---|---|
| CI is green on hello world | Every slice ends green; the hello-world page lands in S0.4a | The `gauntlet` check on each PR |
| Every patch in `gates/selftest/` fails CI | Each gate's slice ships its patch; G-SELF runs them all from S0.8 | G-SELF in the S0.9b gate report: 25 of 25 patches caught |
| The Stop hook blocks a deliberate type error and a deliberate lint error | S0.1 (hook output in the PR), S0.10 (scenarios) | The S0.1 PR and the S0.10 scenarios |
| The owner has received the first gate report with a preview link | S0.7 (report), S0.9a (preview) | The gate report comment on the S0.9a PR |
| The verifier's QA report is in `docs/qa/M0.md` (§8 intro, Appendix B) | S0.11 | The file, with a result for each §6.6 step |

A PR can't show the following, so each is a yes/no the owner confirms after the named slice
merges:

| Owner check | After |
|---|---|
| Branch protection and the three labels are set up, per `docs/ops/branch-protection.md` | S0.6b |
| The first scheduled nightly run is green | S0.8 |
| A push to `master` deploys, and the production `workers.dev` address serves the hello-world page | S0.9a |
| The owner has reviewed the preview together with `docs/qa/M0.md` (§8 intro) | S0.11 |

M0 closes when every row in both tables holds.

## Owner actions

| When | Action |
|---|---|
| Now | `spec-change` PR: whitepaper v0.6 and the `requirements.yml` text under "Proposed spec changes". Slices start after it merges. |
| After S0.3a merges | Turn on `test:fast` in `stop-gate.sh` (§6.7: one line, already there, commented out) |
| After S0.6b merges | Branch protection and labels, per `docs/ops/branch-protection.md` |
| During S0.9a | The Cloudflare dashboard steps listed in S0.9a |
| At each milestone's close | Append it to `trace.enforcedMilestones` in a `gate-change` PR (ADR-0003) |
| S7.2 | Set `mock.enforceOnRepo` to `true` in a `gate-change` PR (G-MOCK) |

## Design rules for M0

1. **Slices only add files.** Owner-controlled files (§2.4: `gates/`, `.github/`, `CODEOWNERS`,
   `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`, `docs/requirements.yml`, `ledger/key.json` and
   `features/`) lock once they are on `master`. No slice edits one that an earlier slice merged.
   Every shared structure is therefore designed for the final site when it is created. In
   particular, S0.1's CI workflow already supports everything later slices need.
2. **One manifest per gate.** Each gate is declared by one file in `gates/gauntlet/` that holds
   its CI order, its command, whether it blocks, and when it runs. `pnpm gauntlet` and the single
   CI job run every manifest in order, write `reports/gates/<id>.json`, keep going after a
   failure, and exit non-zero at the end if any blocking gate failed (OD-2). A new gate is a new
   file, and the CI workflow never needs to change (ADR-0002). A gate built on tests (G-UNIT,
   G-KAT, G-GOLD, G-BDD and the like) runs a whole test directory, so later slices extend it by
   adding test files, never by editing its manifest.
3. **Gate logic is owner-controlled** (OD-1). Gate scripts live in `gates/scripts/` and their
   tests in `gates/tests/`, so weakening a gate after merge needs the owner's `gate-change` PR.
4. **A gate's self-test is its failing test.** Each gate's slice first adds a known-bad patch to
   `gates/selftest/` and shows that it slips through. The slice then builds the gate until the
   patch is caught (P1, P3). Patch names say which gate must catch them, a convention fixed in
   ADR-0002. Patches add new files where they can, so they keep applying as the code grows.
5. **Feature files lock on merge.** M0 scenarios describe behavior that stays true after M1
   replaces the hello-world page.
6. **No owner words.** M0 pages show only mock copy from `src/content/_mock/site.yml`
   (`mock: true`). Tests read expected strings from that file or assert on structure (§2.3).

## Slices

### S0.1 Scaffold, script contract and CI

- **Gates:** G-TYPE, G-LINT
- **R-IDs:** none
- **Adds:**
  - `package.json` with pinned pnpm and Node LTS, and the scripts `fix`, `lint` and `typecheck`
    (§6.7), plus `build`, `test` and `gauntlet`. `test` runs Vitest as a plain runner; its gates
    come in S0.3a. Also `pnpm-lock.yaml`.
  - `astro.config.mjs` (static output); `tsconfig.json` with `strict`,
    `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; `src/pages/index.astro`
    (a placeholder with no copy).
  - `biome.json` with `noExplicitAny`, `noNonNullAssertion`, `noFocusedTests`, `noSkippedTests`
    and cognitive complexity ≤ 10. Warnings fail.
  - `vitest.config.ts`, which includes `gates/tests/`.
  - `gates/run.mjs` (the gauntlet runner, design rule 2), and `gates/gauntlet/` manifests for
    G-TYPE and G-LINT.
  - `.github/workflows/gauntlet.yml`, complete for all of M0 because it locks on merge:
    - Triggers: pull requests (opened, synchronize, reopened, labeled, unlabeled, edited), so a
      label or description change re-runs it; pushes to `master`.
    - Permissions: read contents, read actions (the ratchet reads `master`'s artifacts, S0.6a) and
      read pull requests. The job gets the workflow's token.
    - One job, `gauntlet`, with full history: Node and pnpm at the versions pinned in
      `package.json`; a cache for `.cache/` (Stryker's incremental file, Playwright browsers,
      tool downloads), restored from the branch, then from `master`; `pnpm gauntlet`; then upload
      `reports/` whether it passed or failed.
    - Gates read the PR's labels and description from the event file GitHub provides.
    - Tools (Playwright browsers, gitleaks) are installed by gate commands, so no later slice
      needs a workflow step.
  - `docs/adr/0001-stack.md`: every §4.1 tool at an exact version, checked against current
    documentation (§0.7).
  - `docs/adr/0002-gauntlet.md`: the design rules above; the manifest, report and patch-name
    formats; the workflow contract; the snapshot and baseline paths; how gate-defining tool
    settings are pinned (see Assumptions).
- **Feature files:** none. Stop-hook scenarios land in S0.10, once BDD exists.
- **Self-test patches:** G-LINT: add a test with `.skip` (§6.4). G-TYPE: add a file with a type
  error (stand-in).
- **Exit criteria:**
  - On a clean clone, `pnpm install`, `fix`, `lint`, `typecheck` and `build` all pass.
  - The Stop hook blocks a deliberate type error and a deliberate lint error, then lets the
    turn end once they are fixed. The hook output is in the PR.
  - CI runs G-TYPE and G-LINT and is green. Each patch, pushed on its own, turns the `gauntlet`
    check red. With both pushed together, the run reports both gates as failed. Run links are
    in the PR.
  - Adding a label to the PR re-runs the check (run link in the PR).

### S0.2a Traceability and thresholds

- **Gates:** G-TRACE
- **R-IDs:** none. G-TRACE reads all 51.
- **Uses:** `docs/requirements.yml` (locked on `master`) and ADR-0003 (accepted in v0.5). This
  slice changes neither.
- **Adds:**
  - `gates/thresholds.json`, complete now because it locks on merge:
    - every numeric pass/fail limit in §3 and §6: file and function size, cognitive complexity,
      property-test runs, coverage, mutation score per area, visual difference, Lighthouse
      (R-NFR-01, R-NFR-05), JS budgets (R-NFR-02, R-ASC-09), the frame benchmark's failure limit
      and target (R-ASC-09, G-BENCH), frame rate (R-ASC-04), flashes per second (R-ASC-06),
      text contrast (R-NFR-04), and the experiment's limits (R-EXP-01, E4);
    - each with its direction (`min` or `max`), so the ratchet knows which way is stricter;
    - `trace.enforcedMilestones: ["M0"]` (ADR-0003) and `mock.enforceOnRepo: false` (G-MOCK,
      turned on in S7.2).
  - `gates/scripts/trace.ts`, its tests in `gates/tests/`, and the G-TRACE manifest.
- **Feature files:** none.
- **Self-test patches:** G-TRACE: add a requirement with `milestone: M0` and no scenario (§6.4).
- **Exit criteria:**
  - G-TRACE's tests show it fails on each case in ADR-0003 decision 3: an `@R-…` tag that isn't
    in `requirements.yml`; an enforced requirement with no scenario; a missing field, a
    duplicate ID, an unknown milestone, or a wrong `total`.
  - On the current repo it passes and reports 0/51 covered.
  - A test checks that every limit listed above has an entry in `thresholds.json` with a
    direction.
  - The patch makes G-TRACE fail. CI runs the gate. Its own tests run locally until G-UNIT
    lands in S0.3a.

### S0.2b Source scanners

- **Gates:** G-CODESIZE, G-SUPPRESS
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/codesize.ts` (file and function lengths in `src/lib/**`, measured with the
    TypeScript parser) and `gates/scripts/suppress.ts`, with tests in `gates/tests/`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:** G-SUPPRESS: add `@ts-ignore` without an ADR reference (§6.4).
  G-CODESIZE: add a 41-line function under `src/lib/` (stand-in).
- **Exit criteria:**
  - G-CODESIZE reads its limits from `thresholds.json`: a test that lowers a limit in a copy of
    the file makes a passing fixture fail.
  - G-SUPPRESS fails, with one test each, on `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`,
    every `biome-ignore` form, `v8`/`c8`/`istanbul` ignore comments and `stryker disable`
    comments that have no `ADR-NNNN` reference on the same line.
  - Each patch makes its gate fail.

### S0.3a Sample library, unit, known-answer and coverage tests

- **Gates:** G-UNIT, G-KAT, G-COV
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
      vectors run against `@noble/curves`. G-KAT's manifest runs everything under `tests/kat/`,
      so the JCS vectors (S2.1) are new files, not a manifest change.
  - V8 coverage with thresholds from `thresholds.json` and the repo-wide scope fixed now.
  - The script `test:fast` (§6.7: unit tests related to changed files, under 30 s).
  - Manifests for the three gates.
- **Feature files:** none. This is library code with nothing a visitor sees; the tests are the
  spec.
- **Self-test patches:**
  - §6.4: G-UNIT: change `<` to `<=` in the proof-of-work check.
  - Stand-ins: G-KAT: the SHA-256 wrapper hashes a trimmed input. G-COV: an untested branch
    in `src/lib/`.
- **Exit criteria:**
  - The PR names a commit in its history where the new tests fail (P3).
  - The G-UNIT report shows every property test ran at least 1,000 cases.
  - Coverage on `src/lib/**` is at least 98% for lines, branches and functions, and at least
    90% repo-wide.
  - The SHA-256 and Ed25519 known-answer tests pass.
  - On the machine that runs the Stop hook, `test:fast` after a change to one library file
    finishes in under 30 s. The timed output is in the PR.
  - Each patch makes its gate fail.

### S0.3b Mutation and golden tests

- **Gates:** G-MUT, G-GOLD
- **R-IDs:** none
- **Adds:**
  - `gates/stryker.config.json` (mutates `src/lib/**`, with its incremental file in `.cache/`)
    and `gates/equivalent-mutants.md` (format only, no entries).
  - `gates/scripts/mutation-score.ts`:
    - scores per area against `thresholds.json`; code under `src/lib/` outside the five §6.1
      areas (for example `src/lib/content/`) uses the lower score, 80;
    - fails when a `stryker disable` comment has no matching entry in `equivalent-mutants.md`
      (§2.4).
  - `tests/golden/`: bit-grid snapshots. G-GOLD's manifest runs everything under
    `tests/golden/`, so fingerprints (S2.7) and ASCII frames (S3.1) are new files.
  - `gates/scripts/snapshots.ts`, run by G-GOLD and G-VIS: changing or deleting an existing
    snapshot or visual baseline needs the `snapshot-update` label and a one-line reason per file
    in the PR description. Adding a new one doesn't.
  - The script `test:mut`. Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:**
  - §6.4: G-MUT: delete the assertions from the proof-of-work tests.
  - Stand-in: G-GOLD: `Math.random()` in the bit grid.
- **Exit criteria:**
  - The mutation score for `crypto` and `chain` is at least 90.
  - A second CI run with no source change reuses the cached incremental result. The G-MUT
    report shows the reused mutants.
  - A changed snapshot without the label fails G-GOLD, and passes with the label and a reason.
  - A `stryker disable` comment without an entry in `equivalent-mutants.md` fails G-MUT.
  - Each patch makes its gate fail.

### S0.4a Acceptance and no-JS on hello world

- **Gates:** G-BDD, G-NOJS
- **R-IDs tagged early** (G-TRACE enforces them when M1 closes): R-CNT-02, R-CNT-09, R-NFR-04
- **Adds:**
  - The hello-world page, `src/pages/index.astro` and `src/pages/404.astro`, with `lang`, a
    title, a main landmark and a heading. All text, including the mock marker in the footer,
    comes from `src/content/_mock/site.yml` through a minimal loader (`src/lib/content/site.ts`).
  - `playwright.config.ts`: Chromium, WebKit and Firefox against the built site, served by a
    local static server that answers unknown addresses with the 404 page and status 404 (ADR).
    S0.9a switches it to `wrangler dev` with the deploy config.
  - `tests/bdd/steps/` and `tests/e2e/nojs.spec.ts`.
  - `gates/scripts/routes.ts`: finds routes in `dist/`, for G-NOJS, G-A11Y, G-JS and G-HEADERS.
    It handles every route shape in R-CNT-02 now, because it locks on merge.
  - The `test:bdd` script and manifests.
- **Feature files:** `features/site/baseline.feature`
  - `@R-CNT-09` Scenario: The home page shows its main content without JavaScript
  - `@R-NFR-04` Scenario: Pinch zoom is never disabled
  - `@R-CNT-02` Scenario: An unknown address answers with status 404
- **Self-test patches** (stand-ins): G-BDD: the home page renders an empty main. G-NOJS: the
  home content is rendered only by client JS.
- **Exit criteria:**
  - The scenarios pass in all three engines.
  - With JavaScript disabled, G-NOJS finds the main content on every route in `dist/`.
  - G-TRACE reports 3/51.
  - Each patch makes its gate fail.

### S0.4b Accessibility and visual regression

- **Gates:** G-A11Y, G-VIS
- **R-IDs:** none. R-NFR-04's first scenario landed in S0.4a.
- **Adds:**
  - `tests/e2e/a11y.spec.ts`: axe on every route, in light and dark, at 375 and 1280 px.
  - `tests/e2e/visual.spec.ts`, with baselines generated in the CI container and the pixel
    limit from `thresholds.json`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:** §6.4: G-A11Y: add an `<img>` without `alt`. Stand-in: G-VIS: change a
  color.
- **Exit criteria:**
  - axe finds 0 violations on every route, in both themes, at both widths.
  - The baselines are committed, and a change above 0.1% of pixels fails G-VIS.
  - Each patch makes its gate fail.

### S0.5a Lighthouse and JS budgets

- **Gates:** G-LH, G-JS
- **R-IDs:** none. R-NFR-01 and R-NFR-02 get their scenarios with the M1 pages.
- **Adds:**
  - `gates/lighthouserc.json`: R-NFR-01 assertions, from `thresholds.json`, for `/`, one post,
    `/work/`, `/chain/` and 404. Routes not yet in `dist/` are skipped.
  - `gates/size-limit.json`: R-NFR-02 budgets by page type, with each route's JS measured from
    `dist/`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches** (stand-ins): G-JS: a client script on `/` imports a 50 KB dependency
  (stands in for the hero-island patch). G-LH: a large render-blocking script.
- **Exit criteria:** both gates pass on hello world; `reports/gates/G-LH.json` and
  `reports/gates/G-JS.json` list by name the routes they skipped; each patch makes its gate fail.

### S0.5b HTML, links and redaction

- **Gates:** G-HTML, G-LINK, G-REDACT
- **R-IDs:** none. R-CNT-08 gets its scenarios with the M1 work pages.
- **Adds:**
  - `gates/htmlvalidate.json`. linkinator checks internal links on PRs; S0.8 schedules the
    weekly external report.
  - `gates/scripts/redact.ts`: collects the org names whose `orgVisibility` is `redacted`
    (the default, D-10) from real and mock work entries, and searches every file in `dist/`
    byte for byte, source maps included. A byte search can't see a name drawn into an image's
    pixels, so the OG images (S2.10) carry their input text in PNG metadata (Assumptions).
  - `src/content/_mock/work/<slug>.md`: one mock work entry (`mock: true`) with a fictional
    redacted org, so G-REDACT has something to find.
  - Manifests for the three gates.
- **Feature files:** none.
- **Self-test patches:**
  - §6.4: G-REDACT: put the mock redacted org name into a page.
  - Stand-ins: G-HTML: a duplicate `id`. G-LINK: a link to a missing page.
- **Exit criteria:** all three gates pass on hello world; G-REDACT's tests show it finds the
  name in HTML, JSON, XML, source maps and image metadata; each patch makes its gate fail.

### S0.5c Supply chain

- **Gates:** G-SECRETS, G-DEPS
- **R-IDs:** none
- **Adds:**
  - gitleaks at a pinned version with a verified checksum, run over the PR's commits. Its
    allowlist covers only `gates/selftest/`.
  - `gates/scripts/deps.ts`:
    - `pnpm audit` finds 0 high or critical vulnerabilities.
    - Licenses are checked against `gates/licenses.json`: MIT, ISC, BSD, Apache-2.0, 0BSD, OFL
      for fonts, and public domain or CC0 for data.
    - Every package in `package.json` is named in an ADR.
  - Tests and manifests.
- **Feature files:** none.
- **Self-test patches** (stand-ins): G-SECRETS: commit a fake API key. G-DEPS: add a
  dependency that no ADR names.
- **Exit criteria:** both gates pass, and each patch makes its gate fail.

### S0.6a Ratchet and label rules

- **Gates:** G-RATCHET
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/ratchet.ts`:
    - No threshold in `thresholds.json` is looser than `master`'s, judged by its direction.
      `trace.enforcedMilestones` only grows, and `mock.enforceOnRepo` never goes back to `false`.
    - Measured coverage and mutation scores are not below `master`'s latest recorded scores,
      taken from `master`'s CI artifacts (ADR).
  - `gates/scripts/labels.ts`, run by G-RATCHET: the §6.3 label rules. A PR carries at most one
    of the three labels, and:
    - `snapshot-update`: snapshot and baseline changes and the code that causes them, but no
      owner-controlled file;
    - `spec-change`: only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`,
      `docs/plan.md`, `docs/adr/` and `SETUP.md`;
    - `gate-change`: only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`,
      `docs/adr/`, `package.json` and the lockfile.
  - Tests in `gates/tests/`, and the manifest.
- **Feature files:** none.
- **Self-test patches:** G-RATCHET: lower a coverage threshold (§6.4).
- **Exit criteria:**
  - G-RATCHET's tests show it fails when a `max` limit rises, a `min` limit falls,
    `trace.enforcedMilestones` shrinks, `mock.enforceOnRepo` goes back to `false`, or a
    measured score drops below `master`'s.
  - The label tests cover each label's allowed paths and the one-label limit.
  - The patch makes G-RATCHET fail.

### S0.6b Ownership and human content

- **Gates:** G-HUMAN
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/human.ts`: no commit in the PR that carries a Claude co-author trailer or
    another agent signature touches `src/content/**` outside `_mock/`, or `ledger/genesis.txt`.
  - `CODEOWNERS` with the §6.3 list; `src/content/_mock/` is left without an owner.
  - `.github/pull_request_template.md` (Appendix C).
  - `docs/ops/branch-protection.md`: the owner's steps for `master` (a PR with code-owner
    review, the `gauntlet` check required (OD-2), linear history, no force pushes) and the
    three labels to create.
  - Tests in `gates/tests/`, and the manifest.
- **Feature files:** none.
- **Self-test patches:** G-HUMAN: an agent-signed commit adds `src/content/posts/<slug>.md`
  (stand-in). The post in the patch is marked `mock: true` and is obviously not the owner's
  writing.
- **Exit criteria:**
  - G-HUMAN's tests show it flags agent-signed commits that touch `src/content/**` outside
    `_mock/` or `ledger/genesis.txt`, and passes the owner's commits.
  - The patch makes G-HUMAN fail.

### S0.7 Gate report

- **Gates:** none. This is the §6.5 aggregator.
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/gate-report.ts`: renders `reports/gates/*.json` in the §6.5 format:
    - the overall result and gate count;
    - each gate's value and its change against `master`;
    - gates that didn't run on this PR (G-SELF, outside the PRs it runs on), shown as skipped
      with the reason;
    - the top 10 surviving mutants;
    - traceability as x/51;
    - visual diffs and the preview link.
  - `.github/workflows/gate-report.yml`: when the `gauntlet` workflow finishes, and again when
    Cloudflare's build check on the PR completes, creates or updates a single comment on the
    PR. The preview link is read from Cloudflare's PR comment or check run. It is the only
    workflow allowed to write to PRs.
  - Tests in `gates/tests/`, with fixture reports and a golden Markdown output.
- **Feature files:** none.
- **Self-test patches:** none (not a gate). Golden tests check its output.
- **Exit criteria:**
  - After two pushes, the PR has one comment, showing the second push's results.
  - With a gate patched to fail, the comment shows FAIL and that gate's name (run link in the
    PR).
  - The gate count in the comment equals the number of manifests in `gates/gauntlet/`.
  - The preview line says "not configured" (Cloudflare is connected in S0.9a).

### S0.8 Gate self-tests and schedules

- **Gates:** G-SELF
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/selftest.ts`: for each patch in `gates/selftest/`, works in a fresh worktree:
    1. Apply the patch.
    2. Commit it with an agent co-author trailer.
    3. Run the gate or gates the patch names and expect them to fail.
    - A patch that no longer applies counts as a G-SELF failure.
    - So does any gate in `gates/gauntlet/`, other than G-SELF, that has no patch.
  - The G-SELF manifest: it runs inside the `gauntlet` check (OD-2) on PRs labelled
    `gate-change` or changing anything under `gates/`, and reports skipped on other PRs.
  - The script `gauntlet:nightly`: the full mutation run and G-SELF.
  - `.github/workflows/nightly.yml`: runs `gauntlet:nightly` every night, plus the weekly
    external-link report, which never blocks.
- **Feature files:** none.
- **Exit criteria:**
  - This PR's gate report shows G-SELF passing: all 23 patches present at this point make their
    gates fail.
  - A test shows G-SELF fails, naming the gate, when a gate has no patch.
  - `pnpm gauntlet:nightly` passes locally, with its output in the PR.

### S0.9a Hosting and security headers

- **Gates:** G-HEADERS
- **R-IDs tagged early:** R-NFR-06
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration (Workers Builds), as D-5 says. Not Pages. GitHub has no deploy workflow and holds
  no Cloudflare secrets.
  - Each push to `master` builds and deploys to production.
  - Each push to any other branch builds a preview. Cloudflare posts the preview URL on the PR,
    as a comment and as a check run, and the gate report (S0.7) links it.
  - Cloudflare builds its own copy of each commit. G-REPRO (S0.9b) is what shows that copy
    matches the bytes the gauntlet checked.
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
  - `gates/scripts/headers.ts` (G-HEADERS, a test on the deploy config):
    - every R-NFR-06 header is set for every path;
    - the CSP has no `unsafe-inline` for scripts;
    - `wrangler.jsonc` still serves `./dist` with no Worker script, because Cloudflare does not
      apply `_headers` to responses a Worker generates.
  - The acceptance tests switch to serving `dist/` with `wrangler dev` and this config, so the
    scenarios see the same headers and 404 handling as Cloudflare.
  - An ADR for hosting (D-5). It records Workers Static Assets through Git integration,
    `SITE_ENV=preview` until launch, and how Cloudflare's build gets the same Node and pnpm
    versions as CI.
  - `docs/ops/hosting.md`: the dashboard steps below.
  - Tests and the manifest.
- **Feature files:** `features/site/security-headers.feature`
  - `@R-NFR-06` Scenario: Every page is served with the required security headers
  - `@R-NFR-06` Scenario: The content security policy never allows inline scripts
  - `@R-NFR-06` Scenario: No page sets a cookie or loads a third-party script
- **Self-test patches** (stand-in): G-HEADERS: remove HSTS from `_headers`.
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
  - On the preview, every page, the 404 page included, carries the R-NFR-06 headers (OD-4). If
    the 404 response lacks them, the slice stops and the owner decides.
  - G-HEADERS passes, and its patch makes it fail.
  - G-TRACE reports 4/51.
  - The owner has received the first gate report with a preview link (an M0 exit criterion).

### S0.9b Reproducible build

- **Gates:** G-REPRO
- **R-IDs tagged early:** R-NFR-08
- **Adds:**
  - `gates/scripts/repro.ts`: two clean builds in separate directories must be byte-identical,
    with any difference listed file by file.
  - `gates/repro-allowlist.json`: empty; only the owner approves entries.
  - Tests and the manifest.
- **Feature files:** `features/site/reproducible-build.feature`
  - `@R-NFR-08` Scenario: Two clean builds of the same commit are byte-identical
- **Self-test patches** (stand-in): G-REPRO: put the build time into a page (stands in for the
  fingerprint `Math.random()` patch).
- **Exit criteria:**
  - G-REPRO passes, and its patch makes it fail.
  - G-SELF, which runs because this PR changes `gates/`, shows all 25 M0 patches caught (an M0
    exit criterion).
  - G-TRACE reports 5/51.

### S0.10 Agent harness guidance

- **Gates:** none. This is the §6.7 guidance layer.
- **R-IDs:** none
- **Adds:**
  - `.claude/rules/crypto.md`, scoped to `src/lib/crypto/**` and `src/lib/chain/**`, carrying
    the §4.4 formats.
  - `.claude/rules/testing.md`, scoped to `tests/**`, `gates/tests/**` and `features/**`. It
    covers: test first; no `.skip`, `.only` or `.todo`; the snapshot rule; expected copy,
    accessible labels included, read from `site.yml` (OD-5).
  - `.claude/agents/verifier.md`: the §6.6 QA procedure, run in a fresh context as a black box,
    writing `docs/qa/M<n>.md`. It adds the OD-6 check: for each R-ID first tagged in an earlier
    milestone that this milestone extends, the new parts have tagged scenarios.
  - Steps that run `.claude/hooks/stop-gate.sh` against a temporary copy of the repo.
  - These files are new, so the lock doesn't apply to them (§2.4). If the guard hook blocks
    them anyway, the slice stops and the owner decides whether to run the session with
    `CLAUDE_HARNESS_UNLOCK=1` (§6.7).
- **Feature files:** `features/harness/stop-hook.feature`
  - `@harness` Scenario: A turn cannot end while there is a type error
  - `@harness` Scenario: A turn cannot end while there is a lint warning
  - `@harness` Scenario: A turn cannot end after a locked file was changed on the branch
  - `@harness` Scenario: A tree that already passed ends the turn without re-running the checks
- **Exit criteria:**
  - The PR links the current Claude Code documentation for rules and subagents, and each new
    file's frontmatter uses only fields that page lists (§0.7).
  - The scenarios pass.
  - `verifier.md` has one section for each §6.6 step and one for the OD-6 check.

### S0.11 M0 QA run

- **Gates:** none
- **R-IDs:** none
- **Runs:** the verifier (S0.10) runs §6.6 for M0 in a fresh context, against this PR's preview
  and the gate output. The agents that built M0 don't run it (P8).
- **Adds:** `docs/qa/M0.md`, with:
  - a result for each §6.6 step: pass, fail, or not applicable with the reason (for example,
    step 4 has no posts to verify in M0);
  - the adversarial cases tried against the M0 gates and pages;
  - the OD-6 check for R-CNT-02, R-CNT-09, R-NFR-04, R-NFR-06 and R-NFR-08, the IDs tagged
    early in M0;
  - surviving mutants, each either killed by a new test in a new slice or proposed for
    `gates/equivalent-mutants.md`, which is locked, so the owner adds it in a `gate-change` PR.
- **Feature files:** none.
- **Exit criteria:**
  - `docs/qa/M0.md` has a result for every §6.6 step and for the OD-6 check.
  - Every failure it lists has a new slice in this plan's Status table (§6.6 step 2).

## Coverage check

### Gates (§6.1): 29 total, 26 in M0

| Gate | Slice | Note |
|---|---|---|
| G-TYPE | S0.1 | |
| G-LINT | S0.1 | |
| G-CODESIZE | S0.2b | §8 doesn't place it (Assumptions) |
| G-SUPPRESS | S0.2b | §8 doesn't place it (Assumptions) |
| G-UNIT | S0.3a | |
| G-KAT | S0.3a | JCS vectors (S2.1) are new files the manifest already runs |
| G-COV | S0.3a | |
| G-MUT | S0.3b | S0.8 schedules the nightly full run |
| G-GOLD | S0.3b | §8 doesn't place it. Fingerprints (S2.7) and ASCII frames (S3.1) are new files the manifest already runs |
| G-BDD | S0.4a | |
| G-TRACE | S0.2a | |
| G-A11Y | S0.4b | |
| G-VIS | S0.4b | "ASCII frozen at frame 0" applies from M3 |
| G-LH | S0.5a | Only `/` and 404 exist in M0; other routes are measured as they appear |
| G-JS | S0.5a | |
| G-HTML | S0.5b | |
| G-LINK | S0.5b | S0.8 schedules the weekly external report |
| G-NOJS | S0.4a | |
| G-CHAIN | **not M0**, S2.5 | Both its checks exist from S2.5: `chain:verify` (S2.4) and the append-only check (S2.5). OD-3 |
| G-MOCK | **not M0**, S1.1 | Proven on sample content under `tests/`; `mock.enforceOnRepo` turns on the repo check in S7.2 (R-CNT-10). OD-3 |
| G-HUMAN | S0.6b | §8 puts it in S1.1; built in M0 per P1 |
| G-REDACT | S0.5b | §8 puts it in S1.6; built in M0 per P1 |
| G-REPRO | S0.9b | §8 doesn't place it (Assumptions) |
| G-BENCH | **not M0**, S3.10 | Its pass condition measures the torus, which arrives in S3.2. OD-3 |
| G-DEPS | S0.5c | |
| G-SECRETS | S0.5c | |
| G-HEADERS | S0.9a | Lands with the deploy config it tests |
| G-RATCHET | S0.6a | Also runs the §6.3 label rules |
| G-SELF | S0.8 | |

### Self-test patches (§6.4): 12 total, 8 in M0

| Patch | Caught by | Slice | Target |
|---|---|---|---|
| Add `.skip` to a test | G-LINT | S0.1 | A new test file |
| Lower a coverage threshold | G-RATCHET | S0.6a | `gates/thresholds.json` |
| Delete the assertions from the proof-of-work tests | G-MUT | S0.3b | Tests of `src/lib/chain/pow.ts` |
| Change `<` to `<=` in the proof-of-work check | G-UNIT | S0.3a | `src/lib/chain/pow.ts` |
| Edit block 1 in the production ledger | G-CHAIN | **not M0**, S2.5 | The fixtures ledger. S7.2 adds a second patch, as a new file, for the production ledger |
| Add a 50 KB dependency to the hero island | G-JS | **not M0**, S3.4 | The hero island |
| Add an `<img>` without `alt` | G-A11Y | S0.4b | A new page |
| Put a redacted org name into a page | G-REDACT | S0.5b | A new page, using the mock redacted org |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO | **not M0**, S2.7 | Fingerprint rendering |
| Remove the reduced-motion check | G-BDD | **not M0**, S3.4 | The island loop |
| Add a requirement ID with no scenario | G-TRACE | S0.2a | `docs/requirements.yml` |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS | S0.2b | A new source file |

### Stand-in self-tests in M0 (in addition to §6.4)

P1 requires every M0 gate to be proven to fail in M0. These cover the 17 M0 gates that §6.4
doesn't test in M0. With the 8 above, all 25 M0 gates other than G-SELF have a patch. G-SELF
has none: it is what runs the patches.

| Gate | Stand-in patch | Slice |
|---|---|---|
| G-TYPE | A new file with a type error | S0.1 |
| G-CODESIZE | A 41-line function under `src/lib/` | S0.2b |
| G-KAT | The SHA-256 wrapper hashes a trimmed input | S0.3a |
| G-COV | An untested branch in `src/lib/` | S0.3a |
| G-GOLD | `Math.random()` in the bit grid | S0.3b |
| G-BDD | The home page renders an empty main | S0.4a |
| G-NOJS | Home content rendered only by client JS | S0.4a |
| G-VIS | A color change | S0.4b |
| G-LH | A large render-blocking script | S0.5a |
| G-JS | A 50 KB dependency in a client script on `/` | S0.5a |
| G-HTML | A duplicate `id` | S0.5b |
| G-LINK | A link to a missing page | S0.5b |
| G-SECRETS | A fake API key | S0.5c |
| G-DEPS | A dependency that no ADR names | S0.5c |
| G-HUMAN | An agent-signed commit adding a post outside `_mock/` | S0.6b |
| G-HEADERS | HSTS removed from `_headers` | S0.9a |
| G-REPRO | The build time written into a page | S0.9b |

Patches present when G-SELF lands in S0.8: 23 (all of the above except G-HEADERS and G-REPRO).
After S0.9b: 25.

### After M0

| Gate | Patch | Slice |
|---|---|---|
| G-MOCK | A production build of the sample content that includes a `mock: true` post (stand-in) | S1.1 |
| G-CHAIN | Edit block 1 in the fixtures ledger (§6.4) | S2.5 |
| G-CHAIN | Re-mine block 1 with a changed header and relink the chain, which only the append-only check catches (stand-in) | S2.5 |
| G-GOLD, G-REPRO | `Math.random()` in fingerprint rendering (§6.4) | S2.7 |
| G-JS | A 50 KB dependency in the hero island (§6.4) | S3.4 |
| G-BDD | Remove the reduced-motion check (§6.4) | S3.4 |
| G-BENCH | A busy loop that pushes the torus frame past 8 ms (stand-in) | S3.10 |
| G-CHAIN | Edit block 1 in the production ledger (§6.4, a new file) | S7.2 |

The fixtures ledger stays for tests after S7.2 (§4.2), so the S2.5 patch keeps applying.

## Spec conflicts

Each conflict names the sources, what this plan follows, and the fix proposed under
"Proposed spec changes" (W = whitepaper, R = `requirements.yml`).

### Affecting M0

1. **G-TRACE scope.** §0.6 (v0.5) and ADR-0003 enforce G-TRACE per milestone, but §0.3 and the
   §6.1 G-TRACE row, which is binding, still require a scenario for every R-ID. Followed §0.6
   and ADR-0003, which the owner adopted in v0.5. Fix: W1, W12.
2. **Unknown tags.** §6.1 says "No unknown tags". ADR-0003 checks only tags shaped like
   `@R-…`, so S0.10's `@harness` tags are allowed. Followed ADR-0003. Fix: W12.
3. **P1 versus later targets.** P1 (binding) says every gate runs and is proven to fail in M0,
   and §8's M0 exit criteria say every G-SELF patch fails CI. Three gates and four §6.4 patches
   target code that arrives in M1 to M3. §8 itself places G-HUMAN and G-MOCK in S1.1 and
   G-REDACT in S1.6. Followed P1 where possible (G-HUMAN and G-REDACT are built in M0, and
   stand-ins prove every M0 gate) and OD-3 for the rest. Fix: W3, W15, W19.
4. **`gates/thresholds.json` placement.** §8 lists it under its S0.6, but it locks on merge, and
   S0.2a and S0.2b need it. It is created complete in S0.2a. Fix: W18.
5. **Security headers.** §8 lists "header checks" under S0.5 as well as G-HEADERS under S0.9.
   Followed S0.9 (here S0.9a), where the deploy config is. Fix: W18.
6. **Who creates `requirements.yml`.** §0.6 makes it a first deliverable that locks on merge,
   but §8 S0.2 still says S0.2 creates it. It was created in the planning PR and is on
   `master`; S0.2a only reads it. Fix: W18.
7. **"Edit block 1 in the production ledger"** (§6.4). R-CRY-03 says there is no production
   ledger before S7.2. The patch targets the fixtures ledger in S2.5, and S7.2 adds a second
   patch for the production ledger. Fix: W15.
8. **Required checks.** §6.3 says every gate is a required check. OD-2 makes one `gauntlet`
   check required. Followed OD-2. Fix: W14. `SETUP.md` §6 already says the same.
9. **Where gate logic lives.** §4.2 puts the ratchet and gate report under `scripts/`, which
   §2.4 and §6.3 don't protect, so an agent could weaken a gate without touching a locked
   file. Followed OD-1 (`gates/scripts/`). Fix: W10.
10. **Feature files without R-IDs.** Appendix B requires feature files tagged with R-IDs. S0.10's
    harness feature has only `@harness` tags. Fix: W21.
11. **The M0 QA report.** §8's intro and Appendix B require the verifier's report at the end of
    every milestone, but §8's M0 exit criteria don't name it. Added S0.11. Fix: W19.
12. **Label scopes.** §6.3 (binding) only says `snapshot-update`, `spec-change` and
    `gate-change` PRs are each limited to "their own kind of change". Read literally, a
    rendering change could never merge: without a snapshot update it fails G-GOLD or G-VIS, and
    the snapshot update couldn't share its PR with the code. Followed the scopes in S0.6a: a
    `snapshot-update` PR may include the code that causes it, and `SETUP.md` counts as spec.
    Fix: W14.

### Later milestones (recorded now)

13. **Copy written into the spec** (§2.3, OD-5). These put visitor-facing text in the spec:
    - the §7 amendment seed ("amended 1 time");
    - R-CRY-08 ("amended N times");
    - R-CNT-03 ("Block", "verify it yourself");
    - R-CNT-10 (the "mock content" marker);
    - R-CRY-13 ("unsigned");
    - R-CRY-14 (the status words on `/chain/`);
    - §4.4.4 (the fingerprint's `aria-label`).

    Followed §2.3: all of it comes from `site.yml`. Fix: W4 to W9, W11, W17. (M1 to M5)
14. **G-MOCK before S7.2.** The §6.1 G-MOCK row runs on every PR and requires "fixtures ledger
    unused", but R-CNT-10 enforces G-MOCK on the repo only from S7.2, and R-CRY-03 uses the
    fixtures ledger until then. Followed R-CNT-10 (`mock.enforceOnRepo`). Fix: W13, R4. (M1, M7)
15. **What a requirement's milestone means.** §0.6 says "the milestone that delivers it";
    `requirements.yml` and ADR-0003 say "the milestone by whose close at least one scenario is
    tagged". R-CNT-02, R-CNT-03, R-NFR-01 and R-NFR-02 are delivered over several milestones.
    Followed ADR-0003, with the verifier's check (OD-6). Fix: W2, W16.
16. **Milestones without exit criteria.** §8 gives none for M3 to M7 and MX, and M1's "every
    Lighthouse budget" includes `/chain/`, which arrives in M4. Fix: W19, W20.
17. **`requirements.yml` text predates v0.5.** It cites v0.4, and the summaries of R-ASC-08,
    R-ASC-09, R-CNT-10 and R-CRY-16 don't match v0.5. G-TRACE reads only IDs and milestones, so
    nothing breaks. Fix: R1 to R5.

## Proposed spec changes

Text for the owner's v0.6 `spec-change` PR. Line numbers are v0.5's. Quoted text is replaced
by the text after the arrow.

### `docs/whitepaper.md`

| # | Where | Change |
|---|---|---|
| W1 | §0.3 (line 69) | "Every `R-*` ID MUST be covered by at least one Gherkin scenario tagged with it (gate G-TRACE)." → "Every `R-*` ID MUST be covered by at least one Gherkin scenario tagged with it by the close of its milestone in `requirements.yml` (gate G-TRACE, ADR-0003)." |
| W2 | §0.6 item 1 (line 76) | "Each requirement records the milestone that delivers it" → "Each requirement records the milestone by whose close at least one scenario MUST be tagged with it. The verifier checks parts delivered later at each milestone (§6.6)" |
| W3 | §2.1 P1 (line 140) | "No feature work starts until every gate runs and is proven to fail on bad input (G-SELF)." → "No feature work starts until every gate whose target exists runs and is proven to fail on bad input (G-SELF). G-CHAIN, G-MOCK and G-BENCH land with their targets, each with its self-test patch in the same slice." |
| W4 | §2.3, third bullet (line 168) | After "Components read strings from it." add "This includes accessible labels, such as `aria-label`, and status words shown to visitors." |
| W5 | R-CNT-03 (line 225) | 'a "Block" section showing:' → "a block section, headed from `site.yml`, showing:". 'and a "verify it yourself" command:' → "and a command for verifying it yourself, labelled from `site.yml`:" |
| W6 | R-CNT-10 (line 241) | 'show a small "mock content" marker in the footer' → "show a small mock-content marker in the footer, worded in `site.yml`" |
| W7 | R-CRY-08 (line 270) | 'The post page shows "amended N times" and lists' → "The post page shows how many times it was amended, worded in `site.yml`, and lists" |
| W8 | R-CRY-13 (line 280) | 'shown as "unsigned"' → "shown as unsigned, worded in `site.yml`" |
| W9 | R-CRY-14 (line 282) | "`/chain/` shows each block's status: none, pending, or confirmed (with the Bitcoin block height)." → "`/chain/` shows each block's status (none, pending, or confirmed with the Bitcoin block height), worded in `site.yml`. `/chain.json` keeps the values in §4.4.5." |
| W10 | §4.2 (lines 429–445) | Under `gates/`, add `run.mjs`, `gauntlet/` (one manifest per gate), `scripts/` (gate scripts, gate-report, ratchet) and `tests/` (tests of the gate scripts). Under `scripts/`, drop "gate-report, ratchet". |
| W11 | §4.4.4 (line 538) | '`aria-label="Fingerprint of block <height>, hash <first 16 hex>…"`' → "an `aria-label` from the fingerprint label in `site.yml`, filled in with the block height and the first 16 hex characters of the hash" |
| W12 | §6.1 G-TRACE (line 598) | "Every R-ID in `requirements.yml` has at least one scenario tag. No unknown tags." → "Every R-ID whose milestone is in `trace.enforcedMilestones` has at least one scenario tag. No `@R-*` tag outside `requirements.yml`. Other tags, such as `@harness`, are allowed." |
| W13 | §6.1 G-MOCK (line 607) | Pass condition → "A production build of the sample content under `tests/` has 0 mock items, 0 mock strings and doesn't use the fixtures ledger. From S7.2 (`mock.enforceOnRepo`), so does the repo's own production build." |
| W14 | §6.3, third and fourth bullets (lines 626–627) | "every gate is a required check" → "the `gauntlet` check, which runs every gate and fails if any blocking gate fails, is required". After "are each limited to their own kind of change." add: "A `snapshot-update` PR changes snapshots and baselines and the code that causes them, but no owner-controlled file. A `spec-change` PR changes only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`, `docs/plan.md`, `docs/adr/` and `SETUP.md`. A `gate-change` PR changes only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/adr/`, `package.json` and the lockfile. A PR carries at most one of these labels." |
| W15 | §6.4 (line 639) | "Edit block 1 in the production ledger" → "Edit block 1 in the ledger (the fixtures ledger from S2.5; a second patch for the production ledger from S7.2)". Add the rows "A production build that includes a `mock: true` post / G-MOCK" and "A busy loop that pushes the torus frame past 8 ms / G-BENCH", and the sentence "Every gate except G-SELF has at least one patch." |
| W16 | §6.6 step 1 (line 673) | Append: "For each R-ID first tagged in an earlier milestone that this milestone extends (for example R-CNT-02's routes), check that the new parts have tagged scenarios." |
| W17 | §7, "Content drift is caught" (line 753) | 'And the post page says "amended 1 time" with the note "fix typo"' → 'And the post page shows 1 amendment, worded from site.yml, with the note "fix typo"' |
| W18 | §8 M0 (lines 838–842) | S0.2: "`docs/requirements.yml` from §3, plus the G-TRACE script." → "`gates/thresholds.json` and the G-TRACE script, which reads `docs/requirements.yml` (§0.6)." S0.5: drop "and header checks". S0.6: drop "`thresholds.json`,". |
| W19 | §8 M0 exit and M1 (lines 848, 852, 857, 860) | M0 exit: "every G-SELF patch fails CI" → "every patch in `gates/selftest/` fails CI", and add "and the verifier's report is in `docs/qa/M0.md`". S1.1: "plus G-MOCK and G-HUMAN" → "plus G-MOCK (G-HUMAN is built in M0)". S1.6: "Redaction and G-REDACT" → "Redaction (G-REDACT is built in M0)". M1 exit: "every Lighthouse budget is met" → "every Lighthouse budget is met on the G-LH routes that exist". |
| W20 | §8, M3 to M7 and MX | Add to §8's intro: "Every milestone's exit criteria also include: all of its features pass, the gauntlet is green, and the verifier's report is in `docs/qa/M<n>.md`." Then add exit criteria. M3: "G-BENCH passes, and the home, about and 404 pages meet their R-NFR-02 budgets." M4: "The verifier checks one inclusion proof by hand (§6.6), and `/verify/` accepts a post and rejects it with one byte changed." M5: "A signed block verifies in `chain:verify` and `/verify/`, and committed `.ots` fixtures show as pending and confirmed, with no network access in builds or tests." M6: "Searching for a word from a post finds it, the page shows the index's expected false-positive rate, and `/search/` meets its R-NFR-02 budget." M7: "G-MOCK passes on the repo's production build, the production ledger starts at genesis, and the owner has completed the S7.4 checklist." MX: "E1 to E6 pass in CI, the owner has recorded E7, and the graduation ADR is merged." |
| W21 | Appendix B (line 1003) | "Its feature files are tagged with R-IDs and approved by the owner." → "Its feature files are tagged with R-IDs (or `@harness` for harness behavior) and approved by the owner." |

### `docs/requirements.yml`

| # | Where | Change |
|---|---|---|
| R1 | Lines 1 and 19 | "v0.4" → the whitepaper version this text was checked against (v0.6) |
| R2 | R-ASC-08 summary | → "Each scene has a one-line monospace caption stating its math, with its text from site.yml." |
| R3 | R-ASC-09 summary | → "Frame computation targets a median of 4 ms or less at 64×32 in the Node benchmark, CI fails above 8 ms, and the hero island is 12 KB gzipped or less." |
| R4 | R-CNT-10 summary | Append: "G-MOCK is proven in M1 on sample content under tests/ and enforced on the repo's production build from S7.2." |
| R5 | R-CRY-16 summary | "with a caption the owner may edit" → "with its caption from site.yml" |

## Assumptions

Each assumption has its ADR, or the slice where its ADR will be written.

- **Requirements schema and G-TRACE scope** (ADR-0003, accepted in v0.5): the fields are `id`,
  `title`, `summary` and `milestone`.
  - Milestones come from §8. NFRs, which §8 doesn't place, are M1, R-NFR-06 included.
  - No R-ID is M0.
  - G-TRACE only checks tags shaped like `@R-…`. Other tags, such as `@harness`, are free.
- **Additive slices, gate manifests and a single CI job** that runs every gate, with results in
  `reports/gates/` (OD-2, ADR-0002, S0.1).
- **Gate logic in `gates/scripts/` and `gates/tests/`** (OD-1, ADR-0002, S0.1). BDD step
  definitions stay in `tests/bdd/steps/`: they grow with every slice, so locking them would
  turn each new step into a `gate-change`. §2.4 forbids weakening them, and G-BDD's patches and
  the verifier check that they still catch failures.
- **Gate-defining tool settings are pinned.** §6.3 doesn't protect `package.json`,
  `tsconfig.json`, `biome.json` or the Vitest and Playwright configs, so an agent could weaken a
  gate there without touching a locked file. The strict TS flags, Biome rules, coverage scope
  and browser list live in `gates/` or are checked against it (ADR-0002, S0.1).
- **ADR-0001 pre-approves every §4.1 dependency** (P9, G-DEPS). Anything else needs its own ADR.
- **The sample library is hex, SHA-256, a proof-of-work check and a bit grid** (ADR in S0.3a),
  not hex alone. This gives three §6.4 patches a real target in M0, and M2 reuses the code
  instead of throwing it away.
- **M0 has 18 slices.** §8's S0.2, S0.3, S0.4, S0.5, S0.6 and S0.9 are split, and S0.11 is
  added, to keep each PR near P7's 400-line target. G-REPRO moved out of hosting because the two
  are unrelated.
- **OG images carry their text in PNG metadata** (ADR in S2.10), so G-REDACT's byte search covers
  them as R-CNT-08 requires. The metadata is fixed for the same input, so G-REPRO still holds.
- **Gate placements §8 doesn't make:** G-CODESIZE and G-SUPPRESS (S0.2b), G-GOLD (S0.3b),
  G-REPRO (S0.9b) and G-CHAIN (S2.5). Each slice's PR records its placement.
- **`thresholds.json` holds every numeric pass/fail limit in §3 and §6, each with a direction**
  (S0.2a). Constants that define data formats (the 16 proof-of-work bits, the 160-character
  summary, the 1200×630 OG image, the Bloom filter's 1%) stay in code and its tests.
- **G-SUPPRESS also covers coverage and mutation suppressions** (`v8`/`c8`/`istanbul` ignore,
  `stryker disable`). Otherwise they would silently widen excludes, which §2.4 forbids (S0.2b).
- **G-COV's "whole repo" means the TypeScript under `src/`, `scripts/` and `gates/scripts/`**,
  excluding tests, config and generated files. It is fixed in S0.3a, because excludes may never
  widen later.
- **Mutation score outside the five areas.** Code under `src/lib/` outside `crypto`, `chain`,
  `ec`, `ascii` and `bloom` uses the lower §6.1 score, 80 (ADR in S0.3b).
- **The snapshot rule covers changes, not additions.** Changing or deleting a snapshot or
  baseline needs the `snapshot-update` label; adding one doesn't. Otherwise every new page would
  need its own `snapshot-update` PR, which §6.3 limits to snapshot changes (ADR in S0.3b).
- **Label scopes** (§6.3 says only "their own kind of change"; Spec conflict 12). The allowed
  paths are listed in S0.6a, and G-RATCHET enforces them (ADR in S0.6a). A `snapshot-update` PR may include the code
  that causes the snapshot change, because otherwise no rendering change could ever merge.
- **G-SELF runs more often than §6.1 requires:** on every PR labelled `gate-change` or changing
  `gates/`, and nightly (S0.8).
- **G-LH and G-JS measure the routes that exist in `dist/`.** Their reports list the routes they
  skipped, so missing routes are visible (S0.5a).
- **Visual baselines are generated in CI's Linux container**, not on a developer's machine
  (S0.4b).
- **Acceptance tests serve `dist/` the way Cloudflare does.** From S0.4a, a static server with a
  404 page; from S0.9a, `wrangler dev` with the deploy config (ADRs in S0.4a and S0.9a).
- **The ratchet's measured baselines come from `master`'s CI artifacts** (ADR in S0.6a).
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration, with no GitHub secrets (D-5). Every build uses `SITE_ENV=preview` until launch,
  because production builds need the owner's `site.yml`. Cloudflare builds its own copy of each
  commit, so G-REPRO is what ties the deployed bytes to the ones the gauntlet checked (ADR in
  S0.9a).
- **G-MOCK's repo check is switched by `mock.enforceOnRepo`** in `thresholds.json`. The owner
  turns it on in S7.2, and G-RATCHET won't let it turn back off (ADR in S1.1).
- **M0 copy is mock only** (`src/content/_mock/site.yml`). The full fallback and production
  rules (R-CNT-10) and G-MOCK arrive in S1.1.
- **Vitest arrives in S0.1 as a plain runner** so that S0.2a can work test first. Until G-UNIT
  lands in S0.3a, the gate scripts' tests run locally only.
