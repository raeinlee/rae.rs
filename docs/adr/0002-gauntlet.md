# ADR-0002: How the gauntlet is built

- Status: Proposed in the S0.1 PR. Accepted when the owner merges it.
- Date: 2026-11-28
- Slice: S0.1 (`m0/s0.1-scaffold`)
- Amended by: ADR-0014 (shared steps, gates side by side; §1 to §3), ADR-0015 (`platforms`), ADR-0059 (`--except`; §2), ADR-0132 (the tool cache; §5)

## Context

§6.1 lists 29 gates. The owner decided that gate logic lives in `gates/` (OD-1), that one
required check named `gauntlet` runs every gate and fails if any blocking gate fails (OD-2), and
that gates land with their targets (OD-3). `gates/` and `.github/` lock once they are on `master`
(§2.4), so no slice can edit what an earlier slice merged. Everything shared must therefore be
designed now for all of M0. `docs/plan.md` ("Design rules for M0") sets out the rules this ADR
makes concrete.

## Decision

### 1. One manifest per gate

Each gate is one file, `gates/gauntlet/<id>.json`. A new gate is a new file; nothing else changes.

```json
{
  "id": "G-TYPE",
  "title": "Types",
  "order": 10,
  "blocking": true,
  "profiles": ["pr"],
  "run": ["pnpm exec astro check", "pnpm exec tsc --noEmit", "pnpm exec node gates/scripts/pins.ts typescript"]
}
```

- `id` matches `G-[A-Z0-9]+`, and the file is named `<id>.json`. No other fields are allowed.
- `order` sets the run order (ties go by id). It is the gate's row in the §6.1 table times 10:
  G-TYPE 10, G-LINT 20, G-CODESIZE 30, G-SUPPRESS 40, G-UNIT 50, G-KAT 60, G-COV 70, G-MUT 80,
  G-GOLD 90, G-BDD 100, G-TRACE 110, G-A11Y 120, G-VIS 130, G-LH 140, G-JS 150, G-HTML 160,
  G-LINK 170, G-NOJS 180, G-CHAIN 190, G-MOCK 200, G-HUMAN 210, G-REDACT 220, G-REPRO 230,
  G-BENCH 240, G-DEPS 250, G-SECRETS 260, G-HEADERS 270, G-RATCHET 280, G-SELF 290.
- `blocking: false` gates are reported but never fail the run.
- `profiles` says when the gate runs. `pr` is `pnpm gauntlet`: locally, on every PR and on every
  push to `master`. `nightly` is the scheduled run (S0.8). A later slice may add a profile, such
  as `weekly`, by using it in a new manifest.
- `run` is a list of shell commands, run in order from the repo root. Every step runs, even after
  one fails, so one run shows every problem. The gate fails if any step exits non-zero.
- Steps call tools and gate scripts directly (`pnpm exec <tool>`,
  `pnpm exec node gates/scripts/<name>.ts`), never a `package.json` script for the check itself,
  because `package.json` is not owner-controlled. A step may call a script to produce what it
  checks, for example `pnpm build`.
- A gate built on tests runs a whole directory, so later slices add test files, not manifest edits.
- A gate that needs a tool installs it from its own step into `.cache/tools/` (for example
  `PLAYWRIGHT_BROWSERS_PATH=.cache/tools/ms-playwright`), so the workflow never changes.

### 2. The runner

`gates/run.mjs` runs the gates of one profile in order: `node gates/run.mjs [--profile <name>]
[--only <id,id>]`. `pnpm gauntlet` runs the same command. `--only` runs exactly the named gates,
whatever their profile; G-SELF uses it. Exit code 0: every blocking gate passed or skipped.
1: a blocking gate failed. 2: a bad manifest or bad arguments.

Each step gets `GAUNTLET_PROFILE`, `GATE_ID` and `GATE_RESULT`, the path of a file the gate may
write. In GitHub Actions each gate's output is a collapsible group, and the run adds a summary
table to the job page.

### 3. Reports

- `reports/gates/<id>.json`: `id`, `title`, `blocking`, `status` (`pass`, `fail` or `skip`),
  `reason`, `durationMs`, `steps` (each `run`, `exitCode`, `durationMs`), `log` and `result`.
- `reports/gates/<id>.log`: everything the gate printed.
- `reports/gauntlet.json`: the profile, the overall status, counts, and each gate's status.
- `result` is the JSON object the gate wrote to `$GATE_RESULT`, or `null`. By convention, `value`
  is a short string for the gate report (S0.7) and `metrics` holds numbers the ratchet compares
  (S0.6a). `"skipped": "<reason>"` marks the gate skipped, but only if every step exited 0. A
  result that is not a JSON object fails the gate.
- Tool output that is not a report (coverage, Playwright traces) goes in `reports/<tool>/`.
- A full run clears `reports/gates/` first; `--only` replaces only the gates it runs.

### 4. Self-test patches

`gates/selftest/<gates>--<what>.patch`, where `<gates>` is every gate that must catch it, joined
with `+` (for example `G-GOLD+G-REPRO--random-fingerprint.patch`). The file starts with a short
description, then a `git diff` that `git apply` applies to the commit it lands in. Every named
gate must fail with the patch applied. Patches add new files where they can, so they keep applying
as the code grows. The slice that adds a gate first adds its patch and shows that it gets through,
then builds the gate until the patch is caught.

### 5. The workflow

`.github/workflows/gauntlet.yml` has one job, `gauntlet`, which is the required check (§6.3).

- Triggers: pull requests (`opened`, `synchronize`, `reopened`, `labeled`, `unlabeled`,
  `edited`) and pushes to `master`. A newer event on a PR cancels the older run; `master` runs
  always finish.
- Permissions: read contents, actions and pull requests. The gauntlet step gets the token as
  `GH_TOKEN` and `GITHUB_TOKEN`. Gates read the PR's labels and description from
  `$GITHUB_EVENT_PATH`. On a push to `master` there is no PR in the event.
- Full git history. Node and pnpm at the versions in `package.json` (ADR-0001).
- Two caches. `.cache/tools/` is keyed by the lockfile and `gates/`. `.cache/state/` holds
  incremental state, such as Stryker's file, and is restored from the branch, then from `master`.
  Gates choose which directory they use.
- `pnpm install --frozen-lockfile`, then the job fails if installing changed any file in the
  repository, so an install script cannot rewrite a gate before it runs.
- Then `node gates/run.mjs`, called directly rather than through `pnpm gauntlet`, because
  `package.json` scripts are not owner-controlled. `docs/plan.md` said `pnpm gauntlet`; both run
  the same runner.
- `reports/` is uploaded as the artifact `gauntlet-reports` (90 days) after every run, pass or fail.

### 6. Snapshots and baselines

- G-GOLD: Vitest file snapshots in `tests/golden/**/__snapshots__/`.
- G-VIS: Playwright's default baseline folders, `tests/e2e/**/*-snapshots/`, generated on the CI
  runner image (ADR-0001).

The snapshot rule (S0.3b) covers changes and deletions in these folders.

### 7. Gate settings in files agents can edit

`tsconfig.json`, `biome.json`, `package.json` and the test configs are not owner-controlled, so a
gate could be weakened there without touching a locked file. Gate-defining settings therefore live
in `gates/`, and the gate checks the editable file against them:

- **TypeScript.** `gates/tsconfig.strict.json` pins `strict`, each flag `strict` turns on,
  `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. `tsconfig.json` extends it. G-TYPE's
  last step, `gates/scripts/pins.ts`, reads `tsconfig.json` with TypeScript's own parser. It fails
  if a pinned option has a different value, or if a `.ts`, `.tsx`, `.mts`, `.cts` or `.astro`
  file that git tracks or would add is left out of the type check.
- **Biome.** `gates/biome.base.json` holds every Biome setting. `biome.json` may only set
  `$schema` and extend exactly that file. G-LINT's last step fails if `biome.json` sets anything
  else, if any other `biome.json` or `biome.jsonc` exists (Biome reads nested ones), or if a
  committed file matches `.gitignore` (Biome skips ignored files).
- **Later slices** follow the same pattern: the coverage scope (S0.3a) and the browser list
  (S0.4a) live in `gates/` or are checked against it.

The Biome settings also do two things §6.1 doesn't spell out:

- **They keep Biome to code.** Biome 2.6 formats Markdown, and `fix` runs on every Stop hook.
  Biome never reads Markdown, MDX or YAML, and it force-ignores `.claude/`, `.human/`, `ledger/`
  and `src/content/`. Otherwise it would rewrite the locked whitepaper, the owner's content and the
  ledger's bytes.
- **They catch tests that never run.** `gates/biome/no-disabled-tests.grit` flags `.todo`, which
  §2.4 forbids but Biome's `noSkippedTests` misses, and Vitest's `skipIf` and `runIf`, which skip
  tests the way `.skip` does.

### 8. Gate scripts

Gate scripts are TypeScript in `gates/scripts/`, run directly by Node's type stripping (stable in
Node 26): no build step and no extra dependency. They use erasable syntax only
(`erasableSyntaxOnly`) and import with `.ts` extensions. They are tested in `gates/tests/`, which
Vitest runs. A script detects that it was started directly by comparing `process.argv[1]` with
its own path, not with `import.meta.main`: Node versions without `import.meta.main` would skip the
script and exit 0, a silent pass.

## Consequences

- Adding a gate means adding a manifest, its script and its tests. The workflow never changes.
- `pnpm gauntlet` runs the same code, in the same order, as CI.
- A gate's logic and settings change only through the owner's `gate-change` PR.
- Gates guard against weakened settings and skipped checks. They don't guard against code written
  to attack the runner: the gauntlet runs the repository's code (for example `astro.config.mjs`).
  The owner's review, CODEOWNERS (S0.6b), G-SELF (S0.8) and the verifier (§6.6) cover that.
