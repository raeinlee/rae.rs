# ADR-0109: One content root per build: the content step before Astro

- Status: Proposed in the S2.7 PR (`m2/s2.7-single-root`). Accepted when the owner merges it.
- Date: 2026-12-14
- Amended by: ADR-0142 (decision 3: Astro reads the documents)
- Change: none to the whitepaper
- Whitepaper: 0.17.0, §2.3, §4.3, §4.4.5, §4.6.1, R-PUB-05, R-CNT-01, R-CNT-04, R-CNT-10
- Builds on: ADR-0072 (the publishable tree), ADR-0073 (build modes), ADR-0107 (projection),
  ADR-0108 (preparation)

## Context

S2.7 wires preparation (S2.6) and projection (S2.5) into every build, removes the loader's mock
fallback and the `draft` field, and keeps `pnpm build` reading `SITE_ENV` and `CONTENT_ROOT`
(design rule 2). The spec leaves open where the step runs, what Astro reads, what `CONTENT_ROOT`
means in each mode, and how errors name files once the build reads copies.

## Decision

1. **The content step runs inside every Astro command,** from an integration's
   `astro:config:setup` hook (`astro.config.mjs`), before Astro loads any content: build, check
   and dev, but not `astro preview`, which only serves `dist/`. It lives in
   `src/lib/content/build.ts` (strict tier). It removes what an earlier run left, runs
   preparation into `src/generated/content/`, then projects every prepared file into
   `src/generated/documents/`, so a build stops on any source the projection refuses. Both
   folders are gitignored (`src/generated/`, §4.2).
2. **`CONTENT_ROOT` names the content folder that only production reads.** Production prepares
   from it (never opening its `drafts/`, ADR-0108). Preview prepares from `src/content/_mock/`,
   whatever `CONTENT_ROOT` says, and never from the mock tree's `drafts/`. Unset still means
   `src/content/`. Only `production` and `preview` exist until S2.9 adds `private`.
3. **Astro reads the prepared root, not yet the documents.** §4.3 says Astro reads only the
   projection's output. Two things stop that here, and both belong to later slices:
   - The build's redaction checks (R-CNT-08, ADR-0065, ADR-0096) need a redacted entry's `org`,
     which its document never holds (§4.4.5).
   - The projection normalizes text to NFC, so the NFD mock post would render from different
     bytes, which could change a G-VIS baseline. S2.7's exit criterion is no baseline change.
   The prepared files are byte-identical to their sources, and the projection has already
   accepted every one, so what Astro renders is what the projection accepted. A preview build of
   this branch writes a `dist/` byte-identical to `master`'s.
4. **Errors name the file the owner wrote.** Preparation and projection errors are prefixed
   with the folder the root was filled from (`CONTENT_ROOT`'s name, or `src/content/_mock`).
   Errors Astro raises about a prepared file (the redaction checks, inline maths) name it by its
   source the same way (`sourceName`).
5. **Site copy comes from the prepared root's `site.yml`.** Every build needs one; nothing falls
   back to another file, since preparation decides what a mode reads. Every preview page carries
   the mock marker; production never does, and refuses a `site.yml` marked mock.
6. **The sample site holds only publishable-tree paths.** Its README moved beside the folder
   (`tests/fixtures/sample-site.md`), since production refuses any other file.
7. **Scenarios that build "from that content folder" build for production,** the only mode that
   reads one. Their fictional entries are therefore not mock-marked.

## Consequences

- One root per build, filled by the mode, as §4.6.1 asks; the build no longer chooses between
  real and mock folders itself.
- A preview build ignores `CONTENT_ROOT`. G-VIS's and G-FIT's mock build keeps working unchanged
  and becomes a plain preview build in S2.8.
- `astro check`, and so the pre-commit hook, prepares the mock tree; a broken mock file fails it.
- Unit tests that need site copy outside a build read the mock tree's `site.yml` themselves.
- Switching Astro to the documents is left to the slice that renders published documents (§4.3);
  it must move the redaction checks before the projection and accept the NFD baseline question.
