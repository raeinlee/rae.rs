# ADR-0022: How G-REPRO builds twice and compares

- Status: Proposed in the S0.9b PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.9b (`m0/s0.9b-repro`)

## Context

R-NFR-08: "Two clean builds of the same commit produce byte-identical `dist/`. Any unavoidable
difference needs an owner-approved allowlist entry." §6.1 gives G-REPRO the pass condition "two
clean builds produce identical output", run on PRs, or nightly if slow. Cloudflare builds its own
copy of each commit (ADR-0019), so this gate is what ties the deployed bytes to the ones the
gauntlet checked. The spec doesn't say what a clean build is, where it runs, or what an allowlist
entry looks like.

## Decision

1. **What is copied.** The files git tracks or would add: tracked files plus untracked files that
   aren't ignored, as they are in the working tree (`git ls-files --cached --others
   --exclude-standard`; deleted files are skipped). Ignored files never come along, so `dist/`,
   `.astro/` and `.cache/` are never carried over. Uncommitted edits count, so a local run checks
   what the developer is about to commit.
2. **Where.** Two new temporary directories, `g-repro-first-*` and `g-repro-second-*`, so the two
   paths differ, in their length too. A build that writes its own location into the output fails.
   Both are removed when the gate ends, pass or fail.
3. **Packages.** Each copy gets its own `node_modules` folder, whose entries link to the
   repository's packages. Hidden entries other than `.bin` and `.pnpm` are left out: they are tool
   caches (`.vite`, `.astro`, ...), and linking them would let one build reuse the other's cache.
   Installing packages twice would cost far more and test pnpm, not the build.
4. **Building.** `pnpm build` runs in each copy, one after the other, with the gate's own
   environment. A build that fails, writes no `dist/`, or runs over 10 minutes fails the gate,
   with the end of its output.
5. **Comparing.** Every file in the two `dist/` trees, compared byte for byte. The gate lists, by
   path, each file found in only one build and each file whose bytes differ, with the offset of
   the first differing byte. Empty folders are ignored: they hold nothing to serve.
6. **Allowlist.** `gates/repro-allowlist.json` is a JSON list of `{ "path", "reason" }` entries.
   `path` is a file's exact path inside `dist/` (no patterns), and `reason` says why the owner
   allowed it. It starts empty (`[]`), only the owner adds entries, and a missing or malformed
   file fails the gate. Excused differences are still reported, as "allowed".
7. **Result.** `$GATE_RESULT` has the value (files compared, differences, allowed), the metrics
   (`files`, `differences`, `allowed`, `buildSeconds`), the differences and excused ones, and the
   problems.
8. **When it runs.** On PRs (`profiles: ["pr"]`, order 230, blocking). One run takes about 2 s on
   the hello-world site, far under the point where §6.1 would move it to nightly.
9. **The scenario** (`features/site/reproducible-build.feature`) builds the same way with the same
   functions, in all three browser projects like every scenario (G-BDD).

## Consequences

- Any source of non-determinism (time, randomness, absolute paths, file order) in what the build
  writes fails the PR that adds it, naming the file.
- The two builds run on the same machine and Node, so a difference that only appears on another
  machine (for example Cloudflare's build image) is not caught here. Node and pnpm are pinned for
  both (ADR-0019, ADR-0021).
- Allowing a difference is an owner decision in a locked file: a `gate-change` PR.
