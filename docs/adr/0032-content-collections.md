# ADR-0032: Content collections, their folders and their schemas

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-02
- Slice: S1.1a (`m1/s1.1a-collections`)
- Follows: ADR-0001 (pinned versions; `@astrojs/mdx` 8.1.6 installed here, as pinned).

## Context

R-CNT-01 names three collections (`posts`, `work`, `log`) and their fields, and requires that a
schema violation fail the build. Design rule 5 in `docs/plan.md` asks for the content folder to
come from an environment variable that only the build reads, so scenarios can build content the
repository must not hold. The whitepaper is silent on several details below.

§0.7 asks for Astro's content-collection API to be checked against current documentation. It was
checked on 2026-12-02 against docs.astro.build (the content collections guide and the
`astro:content` reference) and against the installed `astro` 7.4.13: the config file is
`src/content.config.ts`, `defineCollection` comes from `astro:content`, `glob` from
`astro/loaders`, and `z` from `astro/zod` (Zod 4.6.7). The glob loader accepts a list of patterns.

## Decision

1. **Where entries come from.** Each collection reads `<root>/<collection>/` and
   `<root>/_mock/<collection>/`, where `<root>` is `CONTENT_ROOT` (relative to the project, or
   absolute) and `src/content` when it is unset or empty. Only `src/content.config.ts` reads the
   variable. Choosing between real and mock entries is S1.1b's job (R-CNT-10).
2. **File types.** Posts and work entries are Markdown or MDX; log entries, which have no body,
   are one YAML file each.
3. **Ids.** An entry's id is its file name without folders or extension, so it can become the
   address `/posts/<slug>/`. A real entry and a mock entry with the same file name share an id;
   S1.1b decides which one wins.
4. **Unknown fields fail.** Every schema is strict, so a misspelt field (`drafts: true`) fails the
   build, naming it, instead of being dropped while its default applies.
5. **Defaults.** Lists default to empty and flags to `false`; `lang` defaults to `"en"`
   (R-CNT-01). `orgVisibility` defaults to `"redacted"` (D-10's default), so a work entry that
   doesn't say otherwise must have an `orgDescriptor`. G-REDACT already treats a missing
   `orgVisibility` as redacted. `order` has no default.
6. **What counts as valid.**
   - Text fields must contain something besides spaces.
   - `summary` is at most 160 characters counted as Unicode code points, so an emoji or a CJK
     character counts once.
   - Dates are YAML dates or `YYYY-MM-DD` text. A `period` month is `YYYY-MM`, with months 01 to
     12. The whitepaper doesn't ask for `end` to come after `start`, so this isn't checked.
   - Links (`links[].url` and the log's `url`) must be `http` or `https` addresses, so no
     `javascript:` link can reach a page.
7. **Where the code lives.** The schemas live in `src/lib/content/collections.ts`, under G-COV's
   98% and G-MUT; `src/content.config.ts` only hands them to Astro.
8. **How the scenarios check the mock content.** No page shows collections before S1.3, so the
   "mock content builds" scenario reads the entries Astro stored during the build
   (`node_modules/.astro/data-store.json`), using the `devalue` copy Astro itself depends on. If a
   later Astro release moves the store, that scenario fails instead of passing silently.

## Consequences

- A schema violation fails `pnpm build`. Astro's error names the collection, the entry, the
  field and the file's full path.
- Scenarios build a temporary copy with `CONTENT_ROOT` pointing at a folder of their own; the
  repository's content is never touched.
- Pages don't read the collections yet. Until they do (S1.3), nothing from them reaches `dist/`.
