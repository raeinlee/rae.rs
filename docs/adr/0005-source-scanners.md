# ADR-0005: The source scanners, G-CODESIZE and G-SUPPRESS

- Status: Proposed in the S0.2b PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.2b (`m0/s0.2b-source-scanners`)

## Context

§6.1 sets two gates that read source files:

- G-CODESIZE: "In `src/lib/**`, files ≤ 300 lines and functions ≤ 40 lines".
- G-SUPPRESS: "Every suppression comment has an `ADR-NNNN` reference on the same line".

§2.4 names three suppressions (`@ts-ignore`, `@ts-expect-error`, `biome-ignore`). `docs/plan.md`
adds `@ts-nocheck`, coverage ignore comments and Stryker's disable comments, so that none of them
can widen an exclude in silence. Both gates lock once they are on `master` (§2.4), so they must
already cover every later slice. The spec leaves open:

- which files a gate reads, and what counts as a line, a function and a file in `src/lib/`;
- what a suppression comment looks like for each tool, and in which files the gate looks for one;
- what counts as an ADR reference.

## Decision

### 1. The files gates read

`gates/scripts/source-files.ts` lists the files the repository holds: those git tracks, plus new
files it would add (`git ls-files --cached --others --exclude-standard`).

- Ignored files that nobody committed (`node_modules/`, `dist/`, `.DS_Store`) are not part of the
  repository. A committed file that matches `.gitignore` still counts, and G-LINT fails on it too
  (ADR-0002 §7).
- Only regular files are listed, so a link to a directory is skipped.
- Outside a git repository the listing fails, so a gate can't pass by finding nothing.
- Lines are split the way TypeScript splits them: CR LF, LF, CR, U+2028 and U+2029. A final line
  break ends the last line rather than starting a new one, and an empty file has 0 lines. File
  and function lengths therefore agree.

### 2. G-CODESIZE

- **Where.** Every file under `src/lib/`, matched by whole path segments, so `src/library/` is
  outside it.
- **Limits.** `codesize.fileLines` and `codesize.functionLines` from `gates/thresholds.json`,
  read through `gates/scripts/thresholds.ts` (ADR-0004). A missing limit or a malformed file
  fails the gate. A limit marked `blocking: false` would only warn, as ADR-0004 defines.
- **Which files.**
  - JavaScript and TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`,
    `.cjs`, `.d.ts` included) are measured for both limits.
  - JSON files hold no functions, so only their length is measured.
  - Any other file in `src/lib/` fails the gate, because the gate can't measure the functions
    in it. §4.2 puts library code in `src/lib/`, components in `src/components/`, derived data
    in `src/generated/` (§4.3) and content in `src/content/`.
- **A file's length** is its physical lines, blank lines and comments included.
- **What a function is.** Every function that has a body:
  - function declarations and function expressions, async functions and generators;
  - arrow functions;
  - methods, constructors, and `get` and `set` accessors;
  - class static blocks, which run like a function body.

  Overload signatures, interface and abstract members, `declare` functions and function types
  have no body, so they are not measured.
- **A function's length** runs from the line of its first token to the line of its closing
  token, both included. Decorators and modifiers such as `export` count, and so do blank lines
  and comments inside the function. The doc comment above it doesn't. A nested function counts
  in its own length and in its parent's.
- Physical lines are the simplest measure, and the one a reader sees. Code can't be packed onto
  fewer lines to fit, because G-LINT checks Biome's formatting, which wraps lines at 100
  columns.
- **Biome's `noExcessiveLinesPerFunction` isn't used.** It counts differently and reads its limit
  from Biome's own settings. G-CODESIZE reads the one limit in `thresholds.json`, which the
  ratchet guards (ADR-0004).
- **For the gate report:**
  - `value`: for example `largest file 120/300 lines, longest function 25/40 lines`, or
    `no files in src/lib/`.
  - `metrics`: the files and functions measured, and the largest file and longest function in
    lines.

### 3. What a suppression comment is

A suppression comment is one that a tool in the stack (§4.1) reads as an instruction to skip a
check. G-SUPPRESS looks for one marker per tool, in any letter case. Each form below was checked
against the tool's documentation on 2026-11-29 (§0.7).

| Tool | Gate it weakens | Marker | Forms in the documentation |
|---|---|---|---|
| TypeScript 6.0.3 | G-TYPE | `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` | in line comments and block comments |
| Biome 2.6.9 | G-LINT | `biome-ignore`, `biome-ignore-all`, `biome-ignore-start`, `biome-ignore-end` | the `lint`, `assist`, `syntax` and `format` categories, single rules, and plugins |
| Vitest 5.1.2 coverage | G-COV | `v8 ignore`, `c8 ignore`, `istanbul ignore`, with any white space between the two words | `next`, `next N`, `start`, `stop`, `if`, `else` and `file`, with or without `-- @preserve` |
| StrykerJS 10.x | G-MUT | `Stryker disable` | `next-line`, `all`, a list of mutators, a reason after `:` |
| html-validate 11.23.0 | G-HTML | `html-validate-disable`, `-disable-block`, `-disable-next` | with or without brackets (optional since 10.7.0), reason after `--` or `:` |
| gitleaks 8.30.1 | G-SECRETS | `gitleaks:allow` | anywhere on the line that holds the secret |

- **Markers that end a suppression.** `biome-ignore-end` and `v8 ignore stop` contain their tool's
  marker, so they need a reference too. That keeps one pattern per tool, and a range then cites
  its ADR at both ends. `Stryker restore` and `html-validate-enable` only switch a check back on,
  so they don't count, and neither does `@ts-check`, which switches checking on.
- **Letter case is ignored,** which is stricter than the tools themselves.
- **html-validate and gitleaks** are not in §2.4's list, but their comments switch off G-HTML and
  G-SECRETS just as the others switch off their gates. They are covered now because this gate
  locks on merge. A tool added later with its own suppression comment needs a `gate-change` PR
  that adds its marker.
- **Not covered here:**
  - Settings in configuration files, such as a Biome rule turned off, a coverage exclude or
    Stryker's list of files to mutate. ADR-0002 §7 pins these in `gates/`, and each gate's own
    config there locks.
  - `eslint-disable`, `prettier-ignore` and `rome-ignore`. No tool in the stack reads them.

### 4. Where G-SUPPRESS looks

- **In JavaScript and TypeScript files, only comments count.** They are found with the TypeScript
  parser. A marker inside a string, a template literal, a regular expression or JSX text is data,
  not a suppression. This lets the gate's tests, and later gates' tests (G-MUT reads Stryker's
  comments from S0.3b), keep markers in strings.
- **Every other file is read in full:** `.astro`, `.css`, `.html`, `.json`, YAML, shell scripts
  and Markdown under `src/`. HTML comments in Markdown and `.astro` templates can reach `dist/`,
  where html-validate reads them.
- A marker split across the lines of a block comment, for example `v8` on one line and `ignore`
  on the next, is still found. It counts as being on its first line.
- **Skipped:**
  - **Markdown outside `src/`:** `docs/`, `CLAUDE.md`, `SETUP.md`, `.claude/rules/`,
    `gates/equivalent-mutants.md`. Documentation quotes the markers (the locked whitepaper does,
    in §2.4 and §6.4), and only gitleaks reads Markdown there (see Consequences).
  - **`gates/selftest/`:** the known-bad patches, which hold suppressions on purpose.
  - **The owner's content:** `src/content/` outside `_mock/`, and `ledger/genesis.txt`. A post
    may quote code, and agents can't write there (§2.3, G-HUMAN). Mock content is read.
  - **`.human/`:** the owner's private notes, which gates never open.
  - **Binary files:** a NUL byte in the first 8,000 bytes, the test git itself uses.
- Owner-controlled files are read like any other.

### 5. What counts as an ADR reference

- `ADR-` followed by exactly four digits, in capitals, as a whole word, anywhere on the physical
  line where the marker starts. `ADR-7`, `ADR 0007`, `adr-0007` and `ADR-00007` don't count.
- It must name an ADR that exists: a file `docs/adr/NNNN-<title>.md`. Otherwise `ADR-0000` would
  pass. When a line cites several ADRs, at least one must exist.
- The gate can't judge whether that ADR justifies the suppression. The owner reviews ADRs (§2.2),
  and the gate's report lists every allowed suppression with its ADR, so each one is visible.
- A Stryker disable comment also needs an entry in `gates/equivalent-mutants.md` from S0.3b
  (§2.4, G-MUT). Two gates, two checks.
- **For the gate report:**
  - `value`: for example `2 suppressions, all with an ADR`, or `no suppressions`.
  - `metrics`: the suppressions found, those without a valid reference, and the files read.
  - `suppressions`: each one found, with its file, line, marker, tool and references.

### 6. Self-test patches

- **G-CODESIZE** (stand-in, `docs/plan.md`): a 41-line function under `src/lib/selftest/`.
- **G-SUPPRESS, the §6.4 patch:** `@ts-ignore` without a reference. Biome's `noTsIgnore` rule,
  which `gates/biome.base.json` turns on through the recommended preset, already fails G-LINT on
  it. But the rule's fix is safe, so `pnpm fix`, which the Stop hook runs on every turn, rewrites
  `@ts-ignore` as `@ts-expect-error`. That form passes G-TYPE and G-LINT.
- **G-SUPPRESS, a second patch** (stand-in): the same file with `@ts-expect-error`, which only
  G-SUPPRESS catches. Without it, a self-test could pass because of Biome's rule alone.
- Both G-SUPPRESS patches name only G-SUPPRESS (ADR-0002 §4), so G-SELF proves this gate catches
  both, whatever Biome's settings become.
- All three patches add new files, so they keep applying as the code grows.

### 7. Dependencies

None new. The gate scripts use `typescript` 6.0.3 (ADR-0001), as `gates/scripts/pins.ts` already
does.

## Consequences

- Every suppression in the repository appears in the gate report, with the ADR that allows it.
- Library code in `src/lib/` is JavaScript, TypeScript or JSON. Any other kind of file there needs
  a `gate-change` PR.
- A test that needs a marker in a fixture writes it inside a string. Prose that quotes a marker
  goes in Markdown outside `src/`, or cites an ADR on the same line.
- gitleaks reads every file, so a `gitleaks:allow` in Markdown outside `src/` escapes this gate.
  G-SECRETS (S0.5c) should run gitleaks with `--ignore-gitleaks-allow`, so the comment does
  nothing anywhere and the allowlist stays the only exception.
- If TypeScript moves to 7 (ADR-0001), its JavaScript API changes. `pins.ts` and these scripts
  then move together in one `gate-change` PR.
