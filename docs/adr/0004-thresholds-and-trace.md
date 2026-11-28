# ADR-0004: The thresholds file and how G-TRACE reads requirements and scenarios

- Status: Proposed in the S0.2a PR. Accepted when the owner merges it.
- Date: 2026-11-28
- Slice: S0.2a (`m0/s0.2a-trace`)

## Context

S0.2a adds `gates/thresholds.json` and G-TRACE. Both lock once they are on `master` (§2.4), so
they must already serve every later slice. The whitepaper and ADR-0003 fix what G-TRACE enforces
and that thresholds carry a direction (§6.2). They leave open the file's exact format, which
numbers belong in it, their units, how feature files are parsed, and which parsers to use. P9 and
G-DEPS (S0.5c) require an ADR for every package `package.json` names that ADR-0001 doesn't.

## Decision

### 1. The format of `gates/thresholds.json`

```json
{
  "$comment": "What this file is, for readers.",
  "limits": {
    "coverage.lib.lines": { "value": 98, "direction": "min", "unit": "% of lines covered in src/lib/**", "source": "§6.1 G-COV" }
  },
  "trace": { "enforcedMilestones": ["M0"] },
  "mock": { "enforceOnRepo": false }
}
```

- Each limit has a dotted camelCase name and the fields `value` (a number, 0 or more),
  `direction`, `unit` and `source` (where the spec sets it). `blocking: false` marks a limit that
  only warns. G-BENCH's 4 ms target is the only one.
- `direction: "min"` means a measurement passes at or above the value, so raising it is stricter.
  `"max"` means it passes at or below the value, so lowering it is stricter. G-RATCHET (S0.6a)
  uses this to reject a looser value than `master`'s.
- No other keys are allowed, at the top level, in a limit, or in `trace` and `mock`. A number
  written anywhere but `limits` would escape the ratchet.
- Gates read the file through `gates/scripts/thresholds.ts`. It checks the whole file on every
  read, so a malformed file fails every gate that reads it. A gate that asks for a limit the file
  doesn't have fails too.

### 2. What goes in it

**In:** every number in §3 and §6 that a gate compares a measurement with. That is file and
function size, cognitive complexity, property-test cases, coverage, mutation score per area,
visual difference, the Lighthouse scores and timings (R-NFR-01, R-NFR-05), the JS budgets
(R-NFR-02, R-ASC-09), the frame benchmark's limit and target (R-ASC-09), frame rate (R-ASC-04),
flashes per second (R-ASC-06), text contrast (R-NFR-04), and the experiment's limits (R-EXP-01,
E4). The file holds 38 limits.

**Out:**

- Counts of failures that must be zero: 0 type errors, 0 lint warnings, 0 axe violations, 0
  broken links, 0 vulnerabilities and the like. Each is a pass condition ("nothing fails"), not a
  limit on a measured quantity, and it can't be made stricter, so it stays in the gate's own
  logic, which is also locked. Measured quantities whose limit happens to be 0, such as the 0 kB
  budget for static pages and the experiment's CLS of 0, are in the file with the other budgets.
- Constants that define a data format, such as the 16 proof-of-work bits, the 160-character
  summary, the 1200×630 OG image and the Bloom filter's 1% (`docs/plan.md` Assumptions). They stay
  in code and its tests.
- The conditions a gate measures under: viewport widths (320, 375 and 1280 px), 200% zoom,
  Lighthouse's 3 runs and mobile profile, and the benchmark's 64×32 grid. Each gate's own config
  in `gates/` fixes these when its slice lands, and that config locks like this file.
- Words without a number: R-NFR-01's "target 0" for CLS (no gate acts on it), §6.2's "more than
  one point" (a rule for when the owner raises a threshold), and the limits the spec doesn't
  quantify, such as R-ASC-05's aspect tolerance, R-ASC-07's drag threshold and R-EXP-02's "about
  20%" margin. A slice that needs one of these proposes a value in a `gate-change` PR.

**Mutation score outside the five areas.** `mutation.other` is 80, the lower §6.1 score, for code
under `src/lib/` outside `crypto`, `chain`, `ec`, `ascii` and `bloom` (`docs/plan.md`
Assumptions). It is recorded now because the file locks now. S0.3b's ADR covers how areas are
scored.

### 3. Units

Each limit uses the spec's unit, written out in its `unit` field:

- JS budgets in kB, where 1 kB is 1000 bytes. That is how `size-limit` reads `kB` (its
  `bytes.js`, version 14.3.0), and it is the stricter reading of the spec's "KB".
- Times in ms, so LCP's 1.5 s is 1500.
- Lighthouse scores from 0 to 100, as §3 writes them. Lighthouse CI writes them from 0 to 1, and
  G-LH (S0.5a) converts.
- Visual difference in percent, as §6.1 writes it. Playwright's `maxDiffPixelRatio` is a
  fraction, and G-VIS (S0.4b) converts.

### 4. The file can't fall below the spec

`gates/tests/thresholds.test.ts` holds the spec's value and direction for every limit. The file
may be stricter than those values, never looser, and may hold no limit the test doesn't list.
That keeps the test the complete record of what the spec asks for. G-RATCHET compares the file
with `master`; this test compares it with the spec.

Biome can't read this file, so the cognitive complexity limit also lives in
`gates/biome.base.json`. The same test fails if the two disagree.

### 5. How G-TRACE reads scenarios

- **Where.** Only `features/**/*.feature`. `features/` is owner-controlled, so a scenario
  elsewhere would escape the lock. Feature files outside it don't count toward coverage and
  aren't checked.
- **Parser.** The official Gherkin parser, `@cucumber/gherkin`, at the version `playwright-bdd`
  9.2.1 (ADR-0001) depends on. G-TRACE then sees the same scenarios G-BDD runs.
- **What counts as a tagged scenario.** A scenario that Gherkin compiles to a runnable test (a
  pickle), with the tags it inherits from its Feature, Rule, Scenario or Scenario Outline, and
  Examples. So a tagged feature with no scenarios, or an outline whose Examples have no rows,
  covers nothing. Comments, step text and doc strings are never tags. A feature file that doesn't
  parse fails the gate, because its tags can't be read and G-BDD couldn't run it.
- **Which tags are checked.** Any tag that starts with `@R-`, in any letter case, must name a
  requirement exactly. ADR-0003 says "shaped like `@R-…`". Ignoring case also catches typos such
  as `@r-cnt-01`, which would otherwise pass as a free tag and cover nothing. Tags on features,
  rules and examples are checked too, even when they produce no scenario.

### 6. How G-TRACE reads `docs/requirements.yml`

- YAML 1.2, with duplicate keys rejected. Most YAML parsers keep the last duplicate silently,
  which would let a second `milestone:` line hide the first.
- Every requirement needs `id`, `title`, `summary` and `milestone` as non-empty text. An `id` is
  shaped `R-<AREA>-<number>`. Extra fields are allowed, because they don't affect traceability.
- The known milestones are §8's: M0 to M7, and MX. They are written in `gates/scripts/trace.ts`.
  A requirement or an enforced milestone outside that list fails. A new milestone needs a
  whitepaper change and a `gate-change` PR.
- `total` must be a whole number equal to the number of requirements.
- The result for the gate report (ADR-0002 §3) is `value` (`"covered/total"`), `metrics`
  (`covered`, `total`), coverage per milestone, the covered IDs, and the problems.

### 7. New development dependencies

| Package | Version | License | Why |
|---|---|---|---|
| `yaml` | 2.9.1 | ISC | Parses `docs/requirements.yml`. No dependencies. Its default rejects duplicate keys. |
| `@cucumber/gherkin` | 39.1.0 | MIT | Parses feature files the way `playwright-bdd` does (§5 above). |

`@cucumber/gherkin` brings `@cucumber/messages` 32.3.1 (MIT), `class-transformer` 0.5.1 (MIT) and
`reflect-metadata` 0.2.2 (Apache-2.0), all of which `playwright-bdd` 9.2.1 needs anyway. `yaml`
2.9.1 was already in the lockfile through other tools. Both are dev-only: gate scripts use them,
and nothing in the built site does.

`@cucumber/gherkin` 43.0.0 is newer, but G-TRACE stays on the major `playwright-bdd` uses, so the
two gates parse feature files identically. It moves when `playwright-bdd` does.

Usage follows each project's current documentation (§0.7), checked on 2026-11-28: the Gherkin
README's JavaScript example (`Parser`, `AstBuilder`, `GherkinClassicTokenMatcher`, `compile`) and
the `yaml` documentation at eemeli.org/yaml (`parseDocument`, `uniqueKeys` defaults to `true`,
errors in `doc.errors`, YAML 1.2 core schema by default).

## Consequences

- Every later gate reads its limits from one file, through one module, and fails if the file or
  the limit is missing.
- Raising a limit, or adding one the spec gains later, is a `gate-change` PR that edits this file
  and the spec list in its test together.
- G-TRACE counts a scenario even if `playwright-bdd` won't run it as a normal passing test:
  `@skip`, `@fixme`, `@only` (which skips every other scenario) and `@fail` are special tags
  there. G-BDD (S0.4a) has to reject them, so that a tagged scenario is always one that runs and
  passes.
