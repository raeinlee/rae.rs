# M1 plan: content skeleton

Source: `docs/whitepaper.md` v0.8 (§3.1, §3.5, §5, §8 M1). This file records current state and
has the lowest authority (§0.8): feature files and gates win, then the whitepaper. The M0 plan
follows below, unchanged except for its close status. Its "How each slice is built", Owner
decisions (OD-1 to OD-10), Owner actions, Backlog and Assumptions still apply to M1; locked gate
files cite its sections, so it stays in this file.

M1 turns the hello-world page into a publishable site built from mock content: the three
collections, the design system, the post, work and about pages, feeds and metadata, math and code
rendering, redaction, drafts, and G-MOCK. No cryptography yet: blocks, fingerprints and the
ledger arrive in M2, the ASCII islands in M3.

## M1 requirements

19 R-IDs are due by M1's close (`docs/requirements.yml`). Five already have scenarios from M0.

| R-ID | Tagged in M0 | Scenarios M1 adds | Slice |
|---|---|---|---|
| R-CNT-01 Collections | no | Schema violations fail the build, naming the file and field | S1.1a |
| R-CNT-02 Routes | yes (404) | `/posts/`, `/posts/<slug>/`, `/work/`, `/work/<slug>/`, `/about/`, `/`; `/rss.xml`, sitemap, `/robots.txt`; no client JS on any of them | S1.3a to S1.3e, S1.4a |
| R-CNT-04 Drafts | no | A draft is absent from routes, the feed and the sitemap | S1.7 |
| R-CNT-05 Feeds and metadata | no | Full-content RSS, sitemap, canonical URL, unique title and description, OG and Twitter cards, JSON-LD | S1.4a, S1.4b |
| R-CNT-07 Build-time rendering | no | Math and code render without client JS | S1.3a |
| R-CNT-08 Redaction | no | The work page shows the descriptor, and the name is nowhere in `dist/` | S1.6 |
| R-CNT-09 No-JS | yes (home) | Every route's main content with JS off | S1.7 |
| R-CNT-10 Mock content | no | Preview falls back to mock and marks it; production fails on mock or a missing string | S1.1b |
| R-CNT-11 Empty states | no | Real but empty collections: "no posts yet", hidden sections and nav links | S1.3e |
| R-NFR-01 Performance | no | No layout shift while fonts load; G-LH measures the scores | S1.8 |
| R-NFR-02 JS budgets | no | Pages without islands load no script | S1.8 |
| R-NFR-03 Fonts | no | Self-hosted WOFF2 only, at most 2 families | S1.2b |
| R-NFR-04 Accessibility | yes (zoom) | Keyboard walkthrough with visible focus; 320 px and 200% zoom on every page | S1.2b, S1.3e |
| R-NFR-05 SEO | no | Valid sitemap and `robots.txt`; structured data parses | S1.4a, S1.4b |
| R-NFR-06 Security | yes | Nothing new: the header scenarios iterate over every route | n/a |
| R-NFR-07 Privacy | no | No page requests another origin | S1.8 |
| R-NFR-08 Reproducible builds | yes | Nothing new: the scenario compares every file | n/a |
| R-NFR-09 Browser support | no | Every page shows its main content in Chromium, Firefox and WebKit | S1.2b |
| R-NFR-10 Themes | no | Colors follow `prefers-color-scheme` | S1.2b |

At M1's close the owner appends `"M1"` to `trace.enforcedMilestones` (Owner actions, ADR-0003).

## Design rules for M1

1. **M0's rules still hold:** slices only add to owner-controlled files, one manifest per gate,
   gate logic in `gates/`, a self-test patch for every new gate, no owner words.
2. **Changed baselines and feature files never share a PR.** §6.3 limits a `snapshot-update` PR
   to code, snapshots and baselines, with no owner-controlled file, and `features/` is
   owner-controlled. So a slice that changes how an existing page looks ships its code and
   baselines first (`snapshot-update`), and its scenarios in the next slice. Its failing-first test is a
   unit test. New pages add baselines, which needs no label (ADR-0007), so they ship with their
   scenarios as usual. See "Open questions for the owner", Q1.
3. **Batch look changes.** Each existing page's look changes in as few slices as possible. That
   is why the design system (S1.2a) lands before any new page, and why the navigation, which
   appears on every page, lands with the home page in one `snapshot-update` slice (S1.3d).
4. **Mock content is the test bed.** Every layout case the verifier tries (§6.6 step 2: a
   one-character post, a 10,000-word post, NFD and RTL titles, CJK, emoji, a long unbroken word,
   tags differing only in case, math, code) exists as a mock item under `src/content/_mock/`,
   marked `mock: true`, so G-VIS, G-A11Y and G-BDD see it on every PR.
5. **Build-level scenarios use a sample content root.** Scenarios that need content the repo
   must not have (a schema violation, real but empty collections, a production build) build a
   copy of a sample site under `tests/fixtures/` into a temporary folder. The content root is
   an environment variable read only by the build (S1.1a), so pages never branch on tests.

## Status

**M1 is paused (owner, 2026-12-07).** The site's direction changed in whitepaper 0.10.0: a chain
of authorized states of the whole website, with real content kept outside the repository. S1.8
and S1.9 resume once that spec-change and the harness gate-change that follows it have merged, so
that they run against the new specification and nothing is done twice. Until then, no M1 slice
starts. The code doesn't change meanwhile, and every M1 scenario stays green. R-CNT-04 keeps its
M1 meaning ("a draft is never published"), and S1.7's scenarios still hold.

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S1.0 M1 plan | `m1/s1.0-plan` | none | done (PR #5) |
| S1.1a Collections and schemas | `m1/s1.1a-collections` | G-BDD, G-UNIT | done (PR #6) |
| S1.1b Site copy, mock fallback and production rules | `m1/s1.1b-mock-fallback` | G-BDD, G-UNIT | done (PR #7) |
| S1.1c G-MOCK | `m1/s1.1c-g-mock` | G-MOCK (new) | done (PR #9) |
| S1.2a Design system (`snapshot-update`) | `m1/s1.2a-design-system` | G-VIS, G-A11Y, G-LH | done (PR #10) |
| S1.2b Design-system scenarios | `m1/s1.2b-design-scenarios` | G-BDD | done (PR #13) |
| S1.5 Math and code at build time | `m1/s1.5-katex-shiki` | G-UNIT, G-DEPS | done (PR #16) |
| S1.5b Shared page fixes | `m1/s1.5b-page-fixes` | G-HTML, G-LH, G-UNIT | done (PR #19) |
| S1.3a Posts: `/posts/` and `/posts/<slug>/` | `m1/s1.3a-posts` | G-BDD, G-VIS, G-A11Y | done (PR #20) |
| S1.3b Work: `/work/` and `/work/<slug>/` | `m1/s1.3b-work` | G-BDD, G-VIS, G-A11Y | done (PR #23) |
| S1.3c About: `/about/` | `m1/s1.3c-about` | G-BDD, G-VIS, G-A11Y | done (PR #18) |
| S1.5c Remove the per-post `math` flag | `m1/s1.5c-math-flag` | G-UNIT, G-BDD | done (PR #37) |
| S1.3d Home and navigation (`snapshot-update`) | `m1/s1.3d-home-nav` | G-VIS, G-LINK | done (PR #24) |
| S1.3e Home, navigation and empty-state scenarios | `m1/s1.3e-home-scenarios` | G-BDD | done (PR #25) |
| S1.4a Feed, sitemap and robots | `m1/s1.4a-feeds` | G-BDD, G-LINK, G-HTML | done (PR #39) |
| S1.4b Page metadata and JSON-LD | `m1/s1.4b-metadata` | G-BDD, G-LH | done (PR #41) |
| S1.6 Redaction | `m1/s1.6-redaction` | G-REDACT, G-BDD | done (PR #43) |
| G-VIS on a mock-only build, and G-FIT (`gate-change`) | `gate/g-vis-mock-build` | G-VIS, G-FIT (new), G-SELF | done (PR #44) |
| S1.7 Drafts and no-JS on every route | `m1/s1.7-drafts-nojs` | G-BDD, G-NOJS | done (PR #45) |
| S1.8 Performance, JS and privacy scenarios | `m1/s1.8-nfr-scenarios` | G-BDD, G-LH, G-JS | paused |
| S1.9 M1 QA run | `m1/s1.9-qa` | none | paused |

Slices run in this order. S1.5 runs before S1.3a so that post pages get their baselines once,
with math and code already rendered. S1.5b runs before S1.3a and S1.3b (owner, 2026-12-04): it
fixes in shared code the G-HTML and G-LH failures both slices hit, so neither carries the fix. Sizes are estimates against P7's 400 lines (content, font
files, baselines and lockfiles excluded); a slice that grows past it is split before its PR opens.

### M1 exit criteria (§8) and where they are met

| Exit criterion | Met by |
|---|---|
| All M1 features pass | Every slice; G-BDD on S1.8's PR runs them all |
| Every Lighthouse budget is met on the G-LH routes that exist (`/`, one post, `/work/`, 404) | S1.8 records the G-LH report; `/chain/` arrives in M4 |
| The gauntlet is green | Every slice |
| Every M1 R-ID has a tagged scenario | G-TRACE, once the owner adds `"M1"` to `trace.enforcedMilestones` |
| The verifier's report is in `docs/qa/M1.md` | S1.9 |
| The owner has reviewed the preview with the report | Owner check |

## Operational parameters (whitepaper D-29)

These settings of the publication gate (the `publish` profile, whitepaper §6.1) are operational, not part of
protocol v1. A later owner decision may change them without a minor version of the whitepaper.

| Parameter | Value | Decided |
|---|---|---|
| Runtime budget of the rehearsal stage, on the owner's Mac | 5 minutes | owner, 2026-12-08 |
| G-LH in the `publish` profile | home and one changed post, 3 runs each, judged on the median | owner, 2026-12-08 |

## Open questions for the owner

Agents use the default until the owner decides (§0.5). Each default gets its ADR in the named
slice.

**Decided 2026-12-02:** the owner accepted all five defaults below (Q1 to Q5). Each still gets
its ADR in the named slice.

| # | Question | Default | Slice |
|---|---|---|---|
| Q1 | A slice that restyles an existing page can't carry its scenarios (design rule 2). Keep the split, or allow new feature files in `snapshot-update` PRs (a `spec-change` to §6.3 and a `gate-change` to the label rules)? | Keep the split: S1.2a/S1.2b and S1.3d/S1.3e | S1.2a |
| Q2 | KaTeX's HTML output loads about 20 KaTeX font families, but R-NFR-03 allows 2. | Render math as MathML only (`output: "mathml"`): no KaTeX CSS or fonts, and every supported browser renders MathML | S1.5 |
| Q3 | The home page lists "the latest 5 blocks", but blocks arrive in M2. | M1 lists the latest 5 posts by date; S2.8 adds height, fingerprint and hash | S1.3d |
| Q4 | Canonical URLs, the feed and the sitemap need the site's address before the domain is chosen (D-2, M7). | The production `workers.dev` address, set in one place so S7.3 changes one line | S1.4a |
| Q5 | Where the font files come from (D-3: IBM Plex Mono and IBM Plex Sans). | Subset WOFF2 files committed under `public/fonts/`, taken from IBM's OFL release, with the license file beside them; no font package at build time | S1.2a |

**Decided 2026-12-04:**

| # | Question | Decision |
|---|---|---|
| Q6 | S1.3a and S1.3b fail G-HTML (inline styles on code, `<title>` over 70 characters) and G-LH (CLS 0.03 on `/work/`) only because of shared code. Fix it in each slice, or in a slice of its own first? | **Approved:** a new slice, S1.5b "Shared page fixes" (`m1/s1.5b-page-fixes`), before S1.3a and S1.3b |
| Q7 | S1.3a (about 430 changed lines) and S1.3b (about 456) exceed P7's 400-line target. Split them? | **Accepted as P7 exceptions; don't split.** Each slice's list and detail page share scenarios and helpers, so splitting would add overhead. Each PR states the exception and the reason under "Decisions you're locking in" |

## Slices

### S1.0 M1 plan

- **Adds:** this section; M0's close status.
- **Exit criteria:** every M1 R-ID is assigned to a slice; every slice names its gates, feature
  files and exit criteria.

### S1.1a Collections and schemas

- **R-IDs:** R-CNT-01. **Gates:** G-BDD, G-UNIT.
- **Adds:** `src/content.config.ts` with `posts`, `work` and `log` and the R-CNT-01 fields
  (`summary` ≤ 160 characters, at most 5 `outcomes`, `orgDescriptor` required when redacted,
  `period` as `YYYY-MM`, `mock` optional). `@astrojs/mdx` (ADR-0001). Each collection reads the
  real folder and `_mock/`; the content root comes from an environment variable the build reads,
  defaulting to `src/content` (ADR). Mock posts, work entries and log entries covering design
  rule 4, including a named and featured work entry and one log entry of each `kind`.
- **Feature:** `features/content/collections.feature`: a summary of 161 characters fails the
  build, naming the file and field; a redacted work entry without a descriptor fails the build;
  the mock content builds.
- **Exit criteria:** the scenarios pass in 3 engines; Astro's content-collection API is checked
  against current documentation (§0.7) and its version recorded.

### S1.1b Site copy, mock fallback and production rules

- **R-IDs:** R-CNT-10. **Gates:** G-BDD, G-UNIT.
- **Adds:** the loader reads `src/content/site.yml` when it exists and falls back to the mock twin
  in dev and preview builds, per string group; the same per collection. `SITE_ENV=production`
  fails the build, naming the cause, when `site.yml` is missing, a required string is missing, or
  any page, feed or sitemap entry comes from a `mock: true` item. The footer marker shows
  whenever mock copy or content was used. Sample content under `tests/fixtures/sample-site/`
  (clearly fictional, not mock-marked, never deployed) for the production scenarios.
- **Feature:** `features/content/mock-content.feature`: a preview build without real content shows
  mock content and the marker; a production build without `site.yml` fails naming it; a
  production build with a mock post fails naming it; a production build of the sample site
  succeeds with no marker.
- **Exit criteria:** scenarios pass; the repo's own preview build is unchanged.

### S1.1c G-MOCK

- **R-IDs:** R-CNT-10. **Gates:** G-MOCK (new).
- **Adds:** `gates/gauntlet/G-MOCK.json`, `gates/scripts/mock.ts` and its tests. The gate builds
  the sample site with `SITE_ENV=production` and fails on any mock item, any string from
  `src/content/_mock/site.yml` in `dist/`, or a build that used the fixtures ledger. The ledger
  check looks for the fixtures ledger's block hashes in `dist/`; until S2.3 creates that ledger
  there is nothing to compare, and the gate says so (ADR-0034, which replaces the build record
  this line first planned). With `mock.enforceOnRepo` true (S7.2), it also checks the repo's own
  production build. Self-test patch `G-MOCK--production-build-with-mock-post.patch` (§6.4).
- **Exit criteria:** one red `--only` run with the patch applied; the gate's tests reach 100%.

### S1.2a Design system (`snapshot-update`)

- **R-IDs:** R-NFR-03, R-NFR-04, R-NFR-10 (scenarios in S1.2b). **Gates:** G-VIS, G-A11Y, G-LH.
- **Adds:** §5 tokens (`--bg`, `--fg`, `--muted`, `--rule`, `--accent`, light and dark), the four
  type sizes, 68-character prose at 1.6 line height, 1 px rules, visible focus styles, the page
  shell (header with the site name, main, footer) with every string from `site.yml`. IBM Plex Sans
  and Mono (D-3) as self-hosted subset WOFF2 with metric-matched fallbacks (Q5; ADR naming the
  source, subset and license). Red commit: a unit test that every token pair meets 4.5:1 in both
  themes.
- **Changes:** the 24 baselines of `/` and the not-found page, each with a one-line reason.
- **Exit criteria:** G-A11Y 0 violations, G-LH passes on `/` and 404, CLS 0.

### S1.2b Design-system scenarios

- **R-IDs:** R-NFR-03, R-NFR-04, R-NFR-09, R-NFR-10. **Gates:** G-BDD.
- **Feature:** `features/site/design.feature`: fonts load only from the site, as WOFF2, from at
  most 2 families; the page colors follow `prefers-color-scheme`; a keyboard user sees where
  focus is; every page shows its main content in every engine (R-NFR-09, tied to the 3 engines
  G-BDD runs).
- **Exit criteria:** the scenarios pass against S1.2a's site.

### S1.5 Math and code at build time

- **R-IDs:** R-CNT-07 (scenario in S1.3a). **Gates:** G-UNIT, G-DEPS.
- **Adds:** `remark-math`, `rehype-katex` and `katex` (ADR-0001) with MathML output (Q2), Shiki
  with a light and a dark theme through CSS variables. Unit tests over the Markdown pipeline: math
  becomes MathML, code becomes highlighted HTML, and neither adds a `<script>` or a font.
- **Exit criteria:** G-DEPS passes; no existing baseline changes.

### S1.5b Shared page fixes

- **R-IDs:** R-CNT-07, R-NFR-01, R-NFR-03. **Gates:** G-HTML, G-LH, G-UNIT.
- **Why:** S1.3a and S1.3b fail local gates only because of code every page shares (Q6).
- **Adds:** highlighted code carries classes with matching rules in `code.css`, not inline styles
  (G-HTML `no-inline-style`, ADR-0049); the browser `<title>` is cut to 70 characters with "…",
  the visible heading stays whole (G-HTML `long-title`, ADR-0050); the page shell preloads Sans
  SemiBold, the heading face, so it no longer swaps in and shifts `/work/` (CLS 0.03 to 0,
  ADR-0051). Red commit: unit and property tests of the three.
- **Exit criteria:** no gate changed; no existing baseline changes; S1.3a's pages pass G-HTML and
  S1.3b's `/work/` measures CLS ≤ 0.01 with this change applied.

### S1.5c Remove the per-post `math` flag

- **R-IDs:** R-CNT-01, R-CNT-07. **Gates:** G-UNIT, G-BDD.
- **Why:** spec 0.8.1 renders math as MathML on every post with no per-post flag, but `postSchema`
  still accepts `math` and `src/content/_mock/posts/math-sampler.md` sets it (Spec conflicts).
- **Adds:** `math` removed from `postSchema` and from the mock post in one change (the schema is
  strict, so a post that keeps it then fails the build, naming the field). Red commit: a unit test
  that a post with `math` is refused. Runs after S1.3b, so it doesn't collide with the mock posts
  S1.3a adds.

### S1.3a Posts: `/posts/` and `/posts/<slug>/`

- **R-IDs:** R-CNT-02, R-CNT-07. **Gates:** G-BDD, G-VIS, G-A11Y, G-LH.
- **Adds:** the posts list (newest first: title, date; the block columns of R-CNT-02 arrive in
  S2.8) and the post page (title, date, tags, body). Hashes don't exist yet.
- **Feature:** `features/site/posts.feature`: the list shows every published post, newest first;
  a post page shows its title and body; math and code render with no client script.
- **Exit criteria:** new baselines committed from the CI artifact (ADR-0009); G-LH measures the
  first post.

### S1.3b Work: `/work/` and `/work/<slug>/`

- **R-IDs:** R-CNT-02. **Gates:** G-BDD, G-VIS, G-A11Y, G-LH.
- **Adds:** the work list (featured first, then newest period first) and the detail page (role,
  org or descriptor, period, stack, outcomes, links).
- **Feature:** `features/site/work.feature`: the list order; the detail page's fields.

### S1.3c About: `/about/`

- **R-IDs:** R-CNT-02. **Gates:** G-BDD, G-VIS, G-A11Y.
- **Adds:** the bio from `site.yml` and the log timeline, newest first, with each entry's kind
  worded from `site.yml`. The globe arrives in M3 (S3.9).
- **Feature:** `features/site/about.feature`: the bio and every log entry, newest first.

### S1.3d Home and navigation (`snapshot-update`)

- **R-IDs:** R-CNT-02, R-CNT-11 (scenarios in S1.3e). **Gates:** G-VIS, G-LINK, G-A11Y.
- **Adds:** the home page (intro, latest 5 posts (Q3), 3 featured work entries, contact links,
  all from `site.yml` and the collections); navigation on every page, with a section's link
  hidden when it has no content (R-CNT-11). The hero arrives in M3. Red commit: unit tests of the
  home selection and the nav rules.
- **Changes:** the baselines of every existing page, each with a one-line reason.

### S1.3e Home, navigation and empty-state scenarios

- **R-IDs:** R-CNT-02, R-CNT-11, R-NFR-04. **Gates:** G-BDD.
- **Feature:** `features/site/home.feature` and `features/content/empty-states.feature`: the home
  page's sections; a keyboard-only walk reaches every link with visible focus; a production build
  of the sample site with empty collections builds, shows the "no posts yet" line and hides the
  work and log sections and their nav links; every page fits 320 px and 200% zoom without
  horizontal scrolling.

### S1.4a Feed, sitemap and robots

- **R-IDs:** R-CNT-02, R-CNT-05, R-NFR-05. **Gates:** G-BDD, G-LINK, G-HTML, G-REPRO.
- **Adds:** `@astrojs/rss` and `@astrojs/sitemap` (ADR-0001); the site address (Q4); a
  full-content `/rss.xml`, the sitemap and `/robots.txt` pointing to it. No dates from the build
  clock (G-REPRO).
- **Feature:** `features/site/feeds.feature`: the feed lists every published post with its full
  content; the sitemap lists every page and parses; `robots.txt` names the sitemap.

### S1.4b Page metadata and JSON-LD

- **R-IDs:** R-CNT-05, R-NFR-05. **Gates:** G-BDD, G-LH (SEO 100).
- **Adds:** canonical URL, unique title and description per page, Open Graph and Twitter tags, and
  JSON-LD (`Person` on home and about, `BlogPosting` on posts), with every visitor-facing string
  from `site.yml` or the content.
- **Feature:** `features/site/metadata.feature`: every page has a canonical URL and a title and
  description no other page shares; post pages carry `BlogPosting` and home carries `Person`, both
  parsing as JSON. The OG image arrives in S2.10.
- **Depends on:** the `spec-change` PR for ADR-0064 (`spec-change/json-ld-is-not-client-js`): a
  JSON-LD data block is not client JS, so S1.4b narrows the step "the page holds no script" to
  ignore `application/ld+json` blocks. S1.4b merges after it.

### S1.6 Redaction

- **R-IDs:** R-CNT-08. **Gates:** G-REDACT, G-BDD.
- **Adds:** nothing new if S1.3b and S1.4 already show the descriptor everywhere; otherwise the fix.
- **Feature:** `features/content/redaction.feature` (§7 seed): the work pages, feed, sitemap and
  JSON-LD show the descriptor, and no file in `dist/` contains the redacted name.

### Gate-change: G-VIS on a mock-only build, and G-FIT

- **Why:** master's G-VIS failed on 194 of 204 screenshots after the owner edited `site.yml`
  (84d7166, 9731428): its build showed the owner's copy, so every wording edit changed every
  baseline. Every other gate passed.
- **Adds:** G-VIS screenshots a build made from `src/content/_mock/` only; G-FIT (new) checks on
  the real `dist/` that no page scrolls sideways and no text spills out of its box. One-time
  refresh of G-VIS's baselines in the same PR (owner's choice). ADR-0066.
- **Unblocks:** S1.7, which waits until this is merged and master is green.

### S1.7 Drafts and no-JS on every route

- **R-IDs:** R-CNT-04, R-CNT-09. **Gates:** G-BDD, G-NOJS.
- **Adds:** a mock draft post; drafts are left out of every list, page, the feed and the sitemap.
- **Feature:** `features/content/drafts.feature` and `features/site/no-js.feature`: the draft's
  address answers 404 and its title appears in no page, feed or sitemap; every route shows its
  main content with JavaScript off.

### S1.8 Performance, JS and privacy scenarios

- **R-IDs:** R-NFR-01, R-NFR-02, R-NFR-07. **Gates:** G-BDD, G-LH, G-JS.
- **Feature:** `features/site/performance.feature`: no layout shift while a page and its fonts
  load (R-NFR-01; Lighthouse's scores stay with G-LH, ADR); pages with no island load no script
  (R-NFR-02; G-JS measures the island budgets); no page sends a request to another origin
  (R-NFR-07).
- **Exit criteria:** the M1 Lighthouse exit criterion, from the G-LH report.

### S1.9 M1 QA run

- **Gates:** none. The verifier agent runs §6.6 on S1.8's preview in a fresh context and writes
  `docs/qa/M1.md`, including the OD-6 check of the "later" parts listed in `docs/qa/M0.md`.
  Failures become slices S1.10 onward.

## M1 coverage check

| Gate or patch | Slice |
|---|---|
| G-MOCK and its §6.4 patch | S1.1c |
| G-LH on one post and `/work/` | S1.3a, S1.3b (G-LH measures them once they exist) |
| G-JS `js.static` on posts and work | S1.3a, S1.3b (same) |
| No other new gate or patch | The rest of M1 extends existing gates with new files |

---

# M0 plan: the gauntlet (closed 2026-12-02)

Source: `docs/whitepaper.md` v0.8, which states every owner decision below.
This file records current state and has the lowest authority (§0.8): feature files and gates
win, then the whitepaper.
Requirement IDs come from `docs/requirements.yml` (51 IDs). Gate IDs come from §6.1 (29 gates).

## Owner decisions (2026-11-28)

The owner approved OD-1 to OD-6 after the M0 plan audit, and whitepaper v0.6 adopted all six. OD-7 to OD-10 came later, and whitepaper v0.8 states them all: OD-7 in §2.4, §6.3 and §6.7, OD-8 in §6.1 (G-SELF), OD-9 in R-NFR-06 and G-HEADERS, OD-10 in R-CNT-02. Whitepaper v0.8.3 states OD-11 in §6.3. This table records when and why; the whitepaper is the rule.

| # | Decision | Effect on this plan |
|---|---|---|
| OD-1 | Gate logic lives in `gates/scripts/`, and its tests in `gates/tests/`. Both are owner-controlled with the rest of `gates/`. | Every gate script, the route finder, the gate report and the ratchet live there. `scripts/` keeps only the later `chain:*` and `globe:bitmask` tools. |
| OD-2 | One required check, `gauntlet`. It runs every gate and fails if any blocking gate fails. The gate report shows each gate. | The runner never stops at the first failure. G-SELF runs inside the same check. |
| OD-3 | Gates whose target doesn't exist in M0 (G-CHAIN, G-MOCK, G-BENCH) land with their target, each with its self-test patch in the same slice. | M0 builds and proves 26 gates. The other 3 are assigned under "Coverage check". |
| OD-4 | Security headers on the 404 page are a hard requirement. | If Cloudflare doesn't apply `_headers` to the 404 response, S0.9a stops and the owner decides. No ADR can waive it. |
| OD-5 | Every string a visitor reads or hears comes from `site.yml`, accessible labels included (for example the fingerprint's `aria-label`). Golden tests render with the mock `site.yml`. | Mostly M1 to M5. In M0, the hello-world page, its 404 and the mock marker read from `src/content/_mock/site.yml`. |
| OD-6 | A requirement's `milestone` is the milestone by whose close at least one scenario is tagged with it (ADR-0003). At each milestone, the verifier checks that parts delivered later get their own scenarios. | The verifier's instructions (S0.10) carry the check, and S0.11 runs it for M0. |
| OD-7 | (2026-11-30) The repository stays private on GitHub's free plan, which offers no rulesets or branch protection for private repositories. **Since then the repository went public** (`gh repo view --json visibility`: `PUBLIC`, checked 2026-12-05), so GitHub can enforce rulesets, branch protection and CODEOWNERS, and its standard runners cost nothing (ADR-0059). | They are not on yet: on 2026-12-05 `master` had no ruleset and no branch protection. Until the owner turns them on (Owner actions), nothing on GitHub enforces the `gauntlet` check, the force-push block or code-owner review, and a direct push to `master` could still add a merge commit. The owner merges only PRs with a green `gauntlet`; merge commits and squash merging are off in the repository settings, so PRs land by rebase only; the local hooks still guard edits. Branch protection is an Owner action again, no longer waiting on OD-7, set up as OD-11 decides. |
| OD-8 | (2026-12-01) G-SELF runs nightly and on PRs labelled `gate-change`, as whitepaper §6.1 says, and not on other PRs, even ones that change `gates/`. Agents never run it locally unless the owner asks (`pnpm gauntlet:selftest`). | A full G-SELF took 31.4 minutes on PR #28's last completed run (run 47414847131: 1886 s, 28 of 28 patches caught), and 15.3 minutes on the last green nightly (run 46761437635: 920 s, 27 patches). The latest nightly, run 47267000488, failed its control run after 1236 s, so it is no measure. It has not been timed locally. In one job of its own it took 1702 s on PR #32 (run 47451684886: 28 of 28 caught, ADR-0060); split across five jobs, 478 s of wall time on PR #34 (run 47515798562: 28 of 28 caught, 9.0 minutes to the `gauntlet` check, ADR-0061). On a PR, G-SELF's patches are split across five selftest jobs beside the other jobs (ADR-0060, ADR-0061); nightly and `pnpm gauntlet:selftest` still run every patch in one job. Only the owner applies `gate-change`, so only rule changes pay it before merge; an agent's slice is proven the next night. Each slice still proves its own patch once with an `--only` run. ADR-0017. |
| OD-9 | (2026-12-01) Cloudflare previews are exempt from OD-4: on a preview, a 404 for a request that isn't a browser navigation may lack the security headers (QA F1, undocumented Cloudflare behavior with no setting to change it). Production is not exempt and is checked after every deploy. | S0.12 records the exemption in an ADR that replaces ADR-0025's claim, and adds a check of the deployed production site (owner `gate-change`). Every other preview check still applies. |
| OD-10 | (2026-12-01) All four M0 QA failures are fixed in M0 (S0.12 to S0.15), and `/404` must never answer 200: no ADR accepting it. | M0 closes only when S0.12 to S0.15 are done. |
| OD-11 | (2026-12-05) One branch ruleset on `master`, with Repository admin allowed to bypass it always. The owner, the only admin and the only human who will ever work on the repository, may break its rules knowingly. Agents work through their own GitHub account with the Write role, never with the owner's credentials, so the ruleset binds them. No separate code-owner ruleset and no bypass for agents. | Supersedes `docs/ops/branch-protection.md` steps 1 and 3 (who opens PRs, and two rulesets). The ruleset requires a PR with 1 approval and code-owner review (dismissed when new commits are pushed), the `gauntlet` check on an up-to-date branch, linear history, and no force pushes or deletion. An agent can't approve its own PR, so nothing merges without the owner. Whitepaper §6.3 states it. Until both Owner actions are done, the OD-7 fallback applies. |

## Status

A "genesis PR" is a pull request in the private genesis repository, where S0.1 to S0.15 were
built. Work moved to this public repository on 2026-12-01 and its PR numbers start again at #1,
so genesis PR #2 and PR #2 here are different PRs.

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S0.1 Scaffold, script contract, CI | `m0/s0.1-scaffold` | G-TYPE, G-LINT | done (genesis PR #2) |
| S0.2a Traceability and thresholds | `m0/s0.2a-trace` | G-TRACE | done (genesis PR #4) |
| S0.2b Source scanners | `m0/s0.2b-source-scanners` | G-CODESIZE, G-SUPPRESS | done (genesis PR #5) |
| S0.3a Sample library, unit, known-answer and coverage tests | `m0/s0.3a-unit-gates` | G-UNIT, G-KAT, G-COV | done (genesis PR #6) |
| S0.3b Mutation and golden tests | `m0/s0.3b-mutation-golden` | G-MUT, G-GOLD | done (genesis PR #7, landed on `master` by genesis PR #14) |
| S0.4a Acceptance and no-JS on hello world | `m0/s0.4a-acceptance` | G-BDD, G-NOJS | done (genesis PR #8, landed on `master` by genesis PR #14) |
| S0.4b Accessibility and visual regression | `m0/s0.4b-a11y-visual` | G-A11Y, G-VIS | done (genesis PR #9, landed on `master` by genesis PR #14) |
| S0.5a Lighthouse and JS budgets | `m0/s0.5a-perf-budgets` | G-LH, G-JS | done (genesis PR #10) |
| S0.5b HTML, links and redaction | `m0/s0.5b-build-output` | G-HTML, G-LINK, G-REDACT | done (genesis PR #11) |
| S0.5c Supply chain | `m0/s0.5c-supply-chain` | G-SECRETS, G-DEPS | done (genesis PR #12); gitleaks race fix done (genesis PR #31, gate-change, ADR-0024) |
| S0.6a Ratchet and label rules | `m0/s0.6a-ratchet` | G-RATCHET | done (genesis PR #16) |
| S0.6b Ownership and human content | `m0/s0.6b-ownership` | G-HUMAN | done (genesis PR #20) |
| S0.8 Gate self-tests and schedules | `m0/s0.8-selftest` | G-SELF | done (genesis PR #22) |
| S0.7 Gate report | `m0/s0.7-gate-report` | none | done (genesis PR #24) |
| S0.9a Hosting and security headers | `m0/s0.9a-hosting` | G-HEADERS | done (genesis PR #25, #27); preview-build fix done (genesis PR #32, ADR-0025) |
| S0.9b Reproducible build | `m0/s0.9b-repro` | G-REPRO | done (genesis PR #29) |
| S0.10 Agent harness guidance | `m0/s0.10-harness-guidance` | none | done (genesis PR #30) |
| S0.11 M0 QA run | `m0/s0.11-qa` | none | done (genesis PR #33) |
| S0.12 Fix QA F1: preview 404s lose the security headers | `m0/s0.12-preview-404-headers` | G-HEADERS, G-BDD | done (genesis PR #34); the verifier checks headers on production (owner genesis `gate-change` PR #39) |
| S0.13 Fix QA F2: Stop hook misses renamed or moved locked files | `m0/s0.13-hook-locked-renames` | Stop hook | done (genesis PR #35, with the owner's genesis `gate-change` PR #36) |
| S0.14 Fix QA F3: long unbroken words overflow at 320 px | `m0/s0.14-long-word-wrap` | G-BDD, G-A11Y | done (genesis PR #37) |
| S0.15 Fix QA F4: the not-found page answers 200 at `/404` | `m0/s0.15-404-status` | G-BDD, G-LINK | done (genesis PR #38) |

Slices run in this order; S0.8 runs before S0.7 so that G-SELF proves every patch from then on
(owner decision, 2026-11-30). Each is one branch and one PR (P7, CLAUDE.md). From S0.3a to S0.11,
agent sessions built them in review batches of stacked PRs. §8's S0.2 to S0.6 and
S0.9 are split so each PR stays near P7's 400-line target (see Assumptions). Sizes are
estimates: a slice that grows past the target is split again before its PR opens.

### M0 exit criteria (§8) and where they are met

| Exit criterion | Met by | Evidence |
|---|---|---|
| CI is green on hello world | Every slice ends green; the hello-world page lands in S0.4a | The `gauntlet` check on each PR |
| Every patch in `gates/selftest/` fails CI | Each gate's slice ships its patch; G-SELF runs them all from S0.8 | G-SELF in the S0.9b gate report: 27 of 27 patches caught |
| The Stop hook blocks a deliberate type error and a deliberate lint error | S0.1 (hook output in the PR), S0.10 (scenarios) | The S0.1 PR and the S0.10 scenarios |
| The owner has received the first gate report with a preview link | S0.7 (report), S0.9a (preview) | The gate report comment on the S0.9a PR |
| The verifier's QA report is in `docs/qa/M0.md` (§8 intro, Appendix B) | S0.11 | The file, with a result for each §6.6 step |

A PR can't show the following, so each is a yes/no the owner confirms after the named slice
merges:

| Owner check | After |
|---|---|
| The three labels are set up and only rebase merging is allowed, per `docs/ops/branch-protection.md` steps 2 and 4 (branch protection waited on OD-7; now it is an Owner action, per OD-11) | S0.6b |
| The first scheduled nightly run is green | S0.8 |
| A push to `master` deploys, and the production `workers.dev` address serves the hello-world page | S0.9a |
| The owner has reviewed the preview together with `docs/qa/M0.md` (§8 intro) | S0.11 |

M0 closes when every row in both tables holds.

### M0 close status (closed 2026-12-02)

Every slice, S0.1 to S0.15, is done. OD-10 holds: all four QA failures (F1 to F4) are fixed.

| Row | Holds? | Evidence |
|---|---|---|
| CI is green on hello world | yes | `gauntlet` passed on genesis PRs #37, #38 and #39 |
| Every patch in `gates/selftest/` fails CI | yes | G-SELF in the gate report on genesis `gate-change` PR #39: 27 of 27 patches caught |
| The Stop hook blocks a deliberate type and lint error | yes | S0.1 genesis PR #2 and the S0.10 scenarios; renames and moves too since S0.13 |
| The owner has received the first gate report with a preview link | yes | S0.9a genesis PRs #25 and #27 |
| The verifier's QA report is in `docs/qa/M0.md` | yes | genesis PR #33; its four failures became S0.12 to S0.15, all done |
| Labels set up and rebase-only merging | yes | Labels `gate-change`, `spec-change` and `snapshot-update` exist; the repository allows rebase merging only |
| The first scheduled nightly run is green | yes | The 03:17 UTC schedule on 2026-12-01 started no run, so the owner started `nightly` by hand, as this row allowed: run 46761437635 on `3373d30`, green on 2026-12-01 at 22:36 UTC. No scheduled run has appeared yet, so whether the schedule starts runs is still unconfirmed |
| A push to `master` deploys, and production serves the hello-world page | yes | The `production` workflow passes after each merge; `https://personal.r-lee-intl.workers.dev/` answers 200, `/no-such-page/`, `/404` and `/404.html` answer 404 with all 5 R-NFR-06 headers |
| The owner has reviewed the preview together with `docs/qa/M0.md` | yes | The owner closed M0 and started M1 on 2026-12-02 |

M0 closed on 2026-12-02, and M1 planning started (S1.0). `trace.enforcedMilestones`
already starts at `["M0"]` and no requirement belongs to M0 (ADR-0003), so closing M0 needs no
`gate-change` PR; the first one appends `"M1"` when M1 closes.

## Owner actions

| When | Action |
|---|---|
| After S0.3a merges | Turn on `test:fast` in `stop-gate.sh` (§6.7: one line, already there, commented out). **Done** by the owner in `de87495` |
| After S0.6b merges | Labels and merge settings, per `docs/ops/branch-protection.md` steps 2 and 4. **Done** (M0 close status) |
| Now (OD-7, OD-11) | 1. Create the agent account: a GitHub account of its own with the **Write** role on the repository (Settings → Collaborators), a classic token with the `repo` and `workflow` scopes (fine-grained tokens can't reach a repository the account only collaborates on; the account reaches this repository alone), and agents' `gh` and `git` signed in with that token instead of the owner's. **Done** 2026-12-05: `agent-tenx` is a collaborator with the Write role, and a `claude-tenx` session signs in and authors commits as `agent-tenx` |
| Now (OD-11) | 2. Create the branch ruleset (Settings → Rules → Rulesets → New branch ruleset): name `master`; Active; bypass list Repository admin, Always allow; target the default branch; Restrict deletions, Require linear history, Require a pull request before merging (1 approval, dismiss stale approvals, review from Code Owners), Require status checks to pass (`gauntlet` from GitHub Actions, branches up to date), Block force pushes. Check: the next PR shows `gauntlet` as Required. **Done** 2026-12-05: ruleset 28785982, active; GitHub reports `current_user_can_bypass` `always` for the owner and `never` for `agent-tenx` |
| During S0.9a | The Cloudflare dashboard steps listed in S0.9a |
| At each milestone's close | Append it to `trace.enforcedMilestones` in a `gate-change` PR (ADR-0003) |

## Backlog

Decisions and work deferred by the owner. Each names what reopens it.

| Item | Context | Revisit when |
|---|---|---|
| Tidy up after going public | OD-7. The repository is public (checked 2026-12-05); branch protection moved to Owner actions (OD-11). Listed before going public and not confirmed since: check the tracked file under `.human/`; reword CLAUDE.md's "The owner does not read code" for job-market readers (unchanged on `master`); a README explaining the method (`README.md` exists; whether it explains the method is the owner's call). | The owner decides, at the latest before launch (M7) |
| A lasting footer tagline ("Verifiable by design.") | `footer.mockMarker` shows only while a build uses mock content, so it disappears at launch (S7.3, `SITE_ENV=production`). The owner keeps it as the marker's wording until then (decided 2026-12-03). A tagline on every page after launch needs its own string in `site.yml`, written by the owner, and a slice that adds it to the page shell. That changes the look of every page, so it ships as a `snapshot-update` slice, like S1.3d. | The owner decides, at the latest before launch (S7.3) |

## Design rules for M0

1. **Slices only add files.** Owner-controlled files (§2.4: `gates/`, `.github/`, `CODEOWNERS`,
   `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`, `docs/requirements.yml`, `ledger/key.json`,
   `features/` and `lefthook.yml`) lock once they are on `master`. No slice edits one that an earlier slice merged.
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
4. **A gate's self-test is its failing test.** Each gate's slice adds a known-bad patch to
   `gates/selftest/`, builds the gate test first and then the gate, and proves the patch once:
   one red `--only` run with the patch applied ("How each slice is built"). G-SELF then keeps proving it
   (P1, P3). Patch names say which gate must catch them, a convention fixed in
   ADR-0002. Patches add new files where they can, so they keep applying as the code grows.
5. **Feature files lock on merge.** M0 scenarios describe behavior that stays true after M1
   replaces the hello-world page.
6. **No owner words.** M0 pages show only mock copy from `src/content/_mock/site.yml`
   (`mock: true`). Tests read expected strings from that file or assert on structure (§2.3).

## How each slice is built

These rules apply to every slice, whether it is built alone or stacked on another. They follow CLAUDE.md; the faster loop was approved by the owner
on 2026-11-30.

- **Read first:** whitepaper §2, §6.7 and every §6 subsection the slice's gates touch; the
  slice's section, "Design rules for M0", Assumptions and Coverage check in this file; and
  ADR-0001 (pinned versions), ADR-0002 (manifest, report, patch-name and workflow contracts),
  ADR-0004 (`thresholds.json`) and ADR-0005 (the shared file listing, and suppressions).
- **Build only what the slice lists under "Adds".** Install the ADR-0001 versions. For any tool
  installed, check its current official documentation (§0.7) and record the exact version in the
  PR. Files under `gates/` lock on merge, so make them complete for every later use this plan
  describes. Settings that define a gate live in `gates/` or are checked against it
  (ADR-0002 §7).
- **Self-test, once per patch.** Write the gate's self-test patch, then the gate test (failing
  tests before the code; show the failing run), then the gate. Prove the patch once, in the main
  checkout: apply it, run `node gates/run.mjs --only <gate>`, confirm the gate fails, and
  revert, in one command that reverts even if the run crashes:

  ```sh
  git apply gates/selftest/<patch> && (trap 'git apply -R gates/selftest/<patch>' EXIT; node gates/run.mjs --only <gate>)
  ```

  That single red result is the evidence. A gate that reads commits rather than files (G-HUMAN)
  gets a local commit inside the same command, undone before it ends and never pushed. There is
  no "patch gets through before the gate exists" run, no fresh worktree or fresh install, no
  temporary apply and revert commits (on locked files or any other), and no pushing patches or
  watching CI for them. Never end a turn with a patch applied.
- **G-SELF (S0.8) is the standing proof.** It applies and runs every patch in `gates/selftest/`
  nightly and on `gate-change` PRs (OD-8). Once it lands, a slice only adds its patch and the one
  red `--only` result.
  Agents never run G-SELF locally unless the owner asks.
- **Inner loop:** only the tests the change touches, plus the pre-commit hook. One
  `pnpm gauntlet:quick` per slice, at the end, in the main checkout: every gate but G-LH and the
  browser gates. CI runs every gate on the PR (ADR-0059).
- **Evidence:** each exit criterion goes in a table in the PR, with its result and proof: the red
  `--only` run for a self-test patch, the final local `gauntlet:quick` for the rest. Never wait on, poll
  or watch GitHub CI: push, open the PR and move on. The owner reads CI at review.
- **Targets, reported in every PR:** agent time on the slice (aim under 1 hour) and
  `gauntlet:quick` time (aim under 1 minute). If a slice runs over
  either, the PR says why.
- **Spec silent or ambiguous:** choose the simplest option, write an ADR and list it under
  Assumptions. Sources disagree: follow the higher one and list it under Spec conflicts.
- **PR text:** whitepaper Appendix C, plus Spec conflicts and a "Decisions you're locking in"
  list at the top. Put anything that starts with `@` in backticks, so GitHub doesn't notify a
  real user.
- **Status table:** the slice's own row says "in review (PR #n)"; also mark any slice merged
  since the last update "done".
- **Done** when a commit passes the pre-commit hook and `pnpm gauntlet:quick` is green: push, fill in the PR
  description and mark it ready.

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
      `package.json`; two caches under `.cache/`: tool downloads such as Playwright browsers
      (`.cache/tools/`, keyed by the lockfile and `gates/`) and incremental state such as
      Stryker's file (`.cache/state/`, restored from the branch, then from `master`); the
      runner, `node gates/run.mjs`, called directly because `package.json` is not
      owner-controlled (`pnpm gauntlet` runs the same command; ADR-0002); then upload `reports/`
      whether it passed or failed.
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
- **Self-test patches:** G-SUPPRESS: add `@ts-ignore` without an ADR reference (§6.4), and the
  `@ts-expect-error` form the pre-commit hook's `pnpm fix` turns it into (stand-in, ADR-0005).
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
    local static server that answers unknown addresses with the 404 page and status 404 (ADR-0008).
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
    allowlist covers `gates/selftest/` and the five RFC 8032 test keys in G-KAT's Ed25519
    vectors, by exact value (ADR-0012).
  - `gates/scripts/deps.ts` (whitepaper §6.1, v0.7.1):
    - `pnpm audit` finds 0 high or critical vulnerabilities in any package.
    - Every package whose code reaches visitors (what client-side code imports, and the
      packages they bring with them) has a license `gates/licenses.json` allows: MIT, ISC, BSD,
      Apache-2.0, 0BSD and BlueOak-1.0.0, OFL for named font packages, and public domain or CC0
      for named data packages. Licenses of build and test tools are reported, not gated.
    - Every package in `package.json` is named in an ADR.
  - Tests and manifests.
- **Feature files:** none.
- **Self-test patches** (stand-ins): G-SECRETS: commit a fake API key. G-DEPS: add a
  dependency that no ADR names, and, separately, a client script that ships an MPL-2.0 package.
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
  - The G-SELF manifest: it runs nightly and, inside the `gauntlet` check, on PRs labelled
    `gate-change` (OD-8). Other PRs and local runs report it skipped.
  - The script `gauntlet:nightly`: the full mutation run and G-SELF. The script
    `gauntlet:selftest`: G-SELF alone, on demand (OD-8).
  - `.github/workflows/nightly.yml`: runs `gauntlet:nightly` every night, plus the weekly
    external-link report, which never blocks.
- **Feature files:** none.
- **Exit criteria:**
  - G-SELF passes when run (`reports/gates/G-SELF.json`): all 25 patches present at this point
    make their gates fail. (S0.7, the gate report, comes after this slice.)
  - A test shows G-SELF fails, naming the gate, when a gate has no patch.
  - `pnpm gauntlet:nightly` passes locally, with its output in the PR.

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
    4. Settings › Build › Branch control: the production branch is `master` (the default
       branch; the dashboard may not offer a choice), and tick "Enable Preview Builds".
    5. Settings › Build › Build variables and secrets: add `SITE_ENV` = `preview`. It stays
       `preview` until launch (S7.3), because a production build needs your `site.yml`. Node
       comes from `.node-version` in the repository, not from a dashboard variable (ADR-0021).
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
  - G-SELF, which runs because this PR changes `gates/`, shows all 27 M0 patches caught (an M0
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

### S0.12 Fix QA F1: preview 404s lose the security headers

- **Gates:** G-HEADERS, G-BDD
- **R-IDs:** R-NFR-06, R-CNT-02 (OD-4: the 404 headers are a hard requirement)
- **Failure:** on the preview, a request for an unknown address that isn't a browser navigation
  (`curl`, `fetch`, a crawler) gets a bare `Not found` with none of the 5 required headers.
  Browser navigations and production are correct. ADR-0025 assumed previews handle 404s like
  production. The gauntlet missed it because it runs against `wrangler dev` locally, never the
  deployed preview.
- **Owner decision:** OD-9. Previews are exempt; production is checked after every deploy.
  Cloudflare serves the 404 page and `_headers` on a preview only to requests with
  `Sec-Fetch-Mode: navigate`; its documentation (read 2026-12-01) neither describes this nor
  offers a setting for it.
- **Adds:**
  - A failing test first: the R-NFR-06 scenario "An unknown address requested by a non-browser
    client still carries every header" (`docs/qa/M0.md` Step 2), and a way to run the
    security-headers and baseline feature files against a deployed URL given as an environment
    variable.
  - A check that runs those scenarios against the production `workers.dev` address after each
    deploy to `master`: a new workflow, `.github/workflows/production.yml`. It is a new file, so it
    is created on the slice branch and locks when the owner merges it (§2.4); later changes to it
    are `gate-change`.
  - An ADR recording OD-9 and replacing ADR-0025's claim that previews handle 404s like
    production; `docs/ops/hosting.md` notes the exemption.
- **Exit criteria:**
  - The new scenario passes against production, and fails when pointed at a preview (showing the
    check would catch the same fault in production).
  - The production check runs after a deploy to `master` and fails if a header is removed.

### S0.13 Fix QA F2: Stop hook misses renamed or moved locked files

- **Gates:** the Stop hook (§6.7)
- **R-IDs:** none (`@harness`)
- **Failure:** `git mv` of `CLAUDE.md`, or of a feature file inside or out of `features/`,
  staged or committed, ends the turn with exit 0. Deleting the same files is caught.
- **Adds:**
  - A failing test first: the `@harness` scenario "A turn cannot end after a locked file was
    renamed or moved on the branch" (`docs/qa/M0.md` Step 2).
  - The Stop hook treats a rename or move of a locked file like an edit or deletion: one flag
    (`--no-renames`) in `changed_locked_paths`, `.claude/hooks/lib.sh` (ADR-0027).
  - `.claude/hooks/` is locked: the owner makes that change in a `gate-change` PR, merged before
    this slice's PR. The new scenarios go in a new feature file,
    `features/harness/locked-renames.feature`, so no locked feature file changes.
  - CI: G-RATCHET's label rules already check both sides of a rename; CI doesn't check the lock on
    unlabeled PRs (OD-7). No CI change.
- **Exit criteria:**
  - The new scenario fails before the change and passes after.
  - The existing `features/harness/stop-hook.feature` scenarios still pass.

### S0.14 Fix QA F3: long unbroken words overflow at 320 px

- **Gates:** G-BDD, G-A11Y
- **R-IDs:** R-NFR-04
- **Failure:** a 500-character word makes the page 8,008 px wide at 320 px in all 3 engines; a
  long URL makes it 453 px wide in Chromium and WebKit.
- **Adds:**
  - A failing test first: the R-NFR-04 scenario "A very long unbroken word does not make the page
    scroll sideways at 320 px", using mock copy under `src/content/_mock/` (`mock: true`). A new
    feature file, or an owner-approved addition to a locked one.
  - Wrapping rules in the site's stylesheet so long words and URLs break instead of overflowing.
- **Exit criteria:**
  - The scenario fails before the change and passes after, in Chromium, Firefox and WebKit.
  - G-VIS and G-A11Y stay green. Any baseline change carries the `snapshot-update` label and a
    reason.

### S0.15 Fix QA F4: the not-found page answers 200 at `/404`

- **Gates:** G-BDD, G-LINK
- **R-IDs:** R-CNT-02 (also R-NFR-05, due M1)
- **Failure:** `/404.html` redirects (307) to `/404`, which answers 200 with the not-found
  heading, on the preview and in production.
- **Adds:**
  - A failing test first: the R-CNT-02 scenario "The not-found page is never served with status
    200" (`docs/qa/M0.md` Step 2).
  - A fix so `/404` and `/404.html` never answer 200 (OD-10: fixed, not accepted).
- **Exit criteria:**
  - The scenario fails before the change and passes after, on the preview and in production.
  - G-HEADERS and the R-NFR-06 scenarios stay green.

### S0.16 Fix: `ws` advisory through `wrangler`

- **Gates:** G-DEPS
- **R-IDs:** none
- **Failure:** GHSA-37g9-w4hg-h9qr (high, published 2026-12-01) affects `ws@8.21.0`, which
  `wrangler` brings in through `miniflare`. G-DEPS fails on every run; no newer `wrangler` fixes it.
- **Adds:** a pnpm override to `ws@8.23.1` in `pnpm-workspace.yaml`, and ADR-0030.
- **Exit criteria:** G-DEPS passes, and the gates that run the site through `wrangler dev`
  (G-BDD, G-NOJS, G-HEADERS, G-LH) still pass.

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
| G-HUMAN | S0.6b | Built in M0 (P1, §8 S1.1) |
| G-REDACT | S0.5b | Built in M0 (P1, §8 S1.6) |
| G-REPRO | S0.9b | §8 doesn't place it (Assumptions) |
| G-BENCH | **not M0**, S3.10 | Its pass condition measures the torus, which arrives in S3.2. OD-3 |
| G-DEPS | S0.5c | |
| G-SECRETS | S0.5c | |
| G-HEADERS | S0.9a | Lands with the deploy config it tests |
| G-RATCHET | S0.6a | Also runs the §6.3 label rules |
| G-SELF | S0.8 | |

### Self-test patches (§6.4): 14 total, 8 in M0

| Patch | Caught by | Slice | Target |
|---|---|---|---|
| Add `.skip` to a test | G-LINT | S0.1 | A new test file |
| Lower a coverage threshold | G-RATCHET | S0.6a | `gates/thresholds.json` |
| Delete the assertions from the proof-of-work tests | G-MUT | S0.3b | Tests of `src/lib/chain/pow.ts` |
| Change `<` to `<=` in the proof-of-work check | G-UNIT | S0.3a | `src/lib/chain/pow.ts` |
| Edit block 1 in the ledger | G-CHAIN | **not M0**, S2.5 | The fixtures ledger. S7.2 adds a second patch, as a new file, for the production ledger |
| Add a 50 KB dependency to the hero island | G-JS | **not M0**, S3.4 | The hero island |
| Add an `<img>` without `alt` | G-A11Y | S0.4b | A new page |
| Put a redacted org name into a page | G-REDACT | S0.5b | A new page, using the mock redacted org |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO | **not M0**, S2.7 | Fingerprint rendering |
| Remove the reduced-motion check | G-BDD | **not M0**, S3.4 | The island loop |
| Add a requirement ID with no scenario | G-TRACE | S0.2a | `docs/requirements.yml` |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS | S0.2b | A new source file |
| A production build that includes a `mock: true` post | G-MOCK | **not M0**, S1.1 | The sample content under `tests/` |
| A busy loop that pushes the torus frame past 8 ms | G-BENCH | **not M0**, S3.10 | The torus frame function |

### Stand-in self-tests in M0 (in addition to §6.4)

P1 requires every M0 gate to be proven to fail in M0. These 18 patches cover the 17 M0 gates
that §6.4 doesn't test in M0; G-DEPS has two, one for each check a patch can trip (the ADR check
and the license check). With the 8 above, all 25 M0 gates other than G-SELF have a patch. G-SELF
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
| G-DEPS | A client script on `/` that ships an MPL-2.0 package (license check) | S0.5c |
| G-HUMAN | An agent-signed commit adding a post outside `_mock/` | S0.6b |
| G-HEADERS | HSTS removed from `_headers` | S0.9a |
| G-REPRO | The build time written into a page | S0.9b |

G-SUPPRESS also has a stand-in, although §6.4 tests it: `@ts-expect-error` without an ADR
reference (S0.2b). Biome already fails G-LINT on the §6.4 `@ts-ignore` patch, but its safe fix,
which the pre-commit hook's `pnpm fix` applies, rewrites it into this form, which only G-SUPPRESS
catches (ADR-0005).

M0 patches in total: 27 (the 8 §6.4 patches, the 18 stand-ins in the table, and G-SUPPRESS's
extra stand-in). Present when G-SELF lands in S0.8, after S0.6b: 25 (all except G-HEADERS and
G-REPRO). S0.7 adds none. After S0.9b: 27.

### After M0

| Gate | Patch | Slice |
|---|---|---|
| G-MOCK | A production build of the sample content that includes a `mock: true` post (§6.4) | S1.1 |
| G-CHAIN | Edit block 1 in the fixtures ledger (§6.4) | S2.5 |
| G-CHAIN | Re-mine block 1 with a changed header and relink the chain, which only the append-only check catches (stand-in) | S2.5 |
| G-GOLD, G-REPRO | `Math.random()` in fingerprint rendering (§6.4) | S2.7 |
| G-JS | A 50 KB dependency in the hero island (§6.4) | S3.4 |
| G-BDD | Remove the reduced-motion check (§6.4) | S3.4 |
| G-BENCH | A busy loop that pushes the torus frame past 8 ms (§6.4) | S3.10 |
| G-CHAIN | Edit block 1 in the production ledger (§6.4, a new file) | S7.2 |

The fixtures ledger stays for tests after S7.2 (§4.2), so the S2.5 patch keeps applying.

## Spec conflicts

- **Per-post `math` flag** (resolved by S1.5c, found 2026-12-04). Spec 0.8.1 (R-CNT-01, R-CNT-07, ADR-0039)
  renders math on every post with no flag, but `postSchema` in `src/lib/content/collections.ts`
  still has `math: boolean` and `src/content/_mock/posts/math-sampler.md` sets `math: true`. The
  whitepaper wins: S1.5c removed the flag from both, and a post that still sets it fails the build.

Resolved by whitepaper v0.8.3 (the `spec-change/after-faster-gauntlet` PR), as listed in PR #28's
Spec conflicts:

- §6.1's G-BDD row said every scenario runs in Chromium, WebKit and Firefox; scenarios that open
  no browser run in Chromium only (ADR-0059).
- §6.1's first line said `pnpm gauntlet` runs the gates "in the same order as CI"; CI runs three
  jobs side by side.
- Appendix B asked for `pnpm gauntlet` locally, against §6.7, CLAUDE.md and this plan's
  `gauntlet:quick`.
- OD-7 said the repository is private; it is public.
- OD-8 gave G-SELF as about 7 minutes locally and 9 in CI; it now gives measured runs.
- ADR-0002's "Amended by" line didn't name ADR-0059.

Earlier conflicts: none open. Whitepaper v0.6 and `requirements.yml` (commit `f80c992`) resolved all 17 conflicts
from the M0 plan audit. The v0.6 changelog summarizes them.

## Spec changes applied in v0.6

All 26 proposed changes were applied as written, checked against the v0.6 diff: W1 to W21 in
`docs/whitepaper.md`, R1 to R5 in `docs/requirements.yml`, plus the version, date and
changelog line. The full list, with the v0.5 text each change replaced, is in this file at
commit `20f4d26`.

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
- **The sample library is hex, SHA-256, a proof-of-work check and a bit grid** (ADR-0006),
  not hex alone. This gives three §6.4 patches a real target in M0, and M2 reuses the code
  instead of throwing it away.
- **M0 has 18 slices.** §8's S0.2, S0.3, S0.4, S0.5, S0.6 and S0.9 are split, and S0.11 is
  added, to keep each PR near P7's 400-line target. G-REPRO moved out of hosting because the two
  are unrelated.
- **OG images carry their text in PNG metadata** (ADR in S2.10), so G-REDACT's byte search covers
  them as R-CNT-08 requires. The metadata is fixed for the same input, so G-REPRO still holds.
- **S0.8 runs before S0.7** (owner decision, 2026-11-30), although §8 lists S0.7 first. §8
  lists M0's contents and sets no order, and neither slice needs the other's code. Running G-SELF
  first means every later patch is proven by it, and the gate report has a real G-SELF to show.
- **G-DEPS has two patches** (owner decision, 2026-11-30): one for the ADR check, one for the
  license check (whitepaper v0.7.1). One patch trips only one check, so the second is what keeps
  the license check proven.
- **Gate placements §8 doesn't make:** G-CODESIZE and G-SUPPRESS (S0.2b), G-GOLD (S0.3b),
  G-REPRO (S0.9b) and G-CHAIN (S2.5). Each slice's PR records its placement.
- **`thresholds.json` holds every numeric pass/fail limit in §3 and §6, each with a direction**
  (S0.2a). Constants that define data formats (the 16 proof-of-work bits, the 160-character
  summary, the 1200×630 OG image, the Bloom filter's 1%) stay in code and its tests.
- **G-SUPPRESS also covers coverage and mutation suppressions** (`v8`/`c8`/`istanbul` ignore,
  `stryker disable`). Otherwise they would silently widen excludes, which §2.4 forbids. It also
  covers html-validate's disable comments and `gitleaks:allow`, which switch off G-HTML and
  G-SECRETS the same way. Each reference must name an ADR in `docs/adr/` (ADR-0005).
- **G-CODESIZE measures what the spec leaves open as follows** (ADR-0005): physical lines; every
  function with a body, nested ones included; and `src/lib/` holds only JavaScript, TypeScript
  and JSON, so a file the gate can't measure fails it.
- **G-COV's "whole repo" means the TypeScript and JavaScript under `src/`, `scripts/` and
  `gates/scripts/`**, excluding type declarations, tests, config and generated files (ADR-0006).
  It is fixed in S0.3a, because excludes may never widen later.
- **Mutation score outside the five areas.** Code under `src/lib/` outside `crypto`, `chain`,
  `ec`, `ascii` and `bloom` uses the lower §6.1 score, 80 (ADR-0007).
- **The snapshot rule covers changes, not additions.** Changing or deleting a snapshot or
  baseline needs the `snapshot-update` label; adding one doesn't. Otherwise a PR that adds a page
  with its feature file would need the label, and §6.3 bars owner-controlled files, feature
  files included, from `snapshot-update` PRs (ADR-0007).
- **G-RATCHET enforces the §6.3 label scopes** (ADR in S0.6a). §6.1 names no gate for them, and
  they guard the same thing: gates and thresholds changing by the back door.
- **G-SELF runs nightly and on `gate-change` PRs** (OD-8, ADR-0017), not on other PRs that
  change `gates/`, and locally only when the owner asks (`pnpm gauntlet:selftest`).
- **G-LH and G-JS measure the routes that exist in `dist/`.** Their reports list the routes they
  skipped, so missing routes are visible (S0.5a).
- **Visual baselines are generated in CI's Linux container**, not on a developer's machine
  (S0.4b).
- **Acceptance tests serve `dist/` the way Cloudflare does.** From S0.4a, a static server with a
  404 page (ADR-0008); from S0.9a, `wrangler dev` with the deploy config (ADR in S0.9a).
- **The ratchet's measured baselines come from `master`'s CI artifacts** (ADR in S0.6a).
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration, with no GitHub secrets (D-5). Every build uses `SITE_ENV=preview` until launch,
  because production builds need the owner's `site.yml`. Cloudflare builds its own copy of each
  commit, so G-REPRO is what ties the deployed bytes to the ones the gauntlet checked (ADR in
  S0.9a).
- **G-MOCK builds only the sample site.** The repository holds no real content; the publication
  gate checks the owner's real candidate (ADR-0077, which removed `mock.enforceOnRepo`).
- **M0 copy is mock only** (`src/content/_mock/site.yml`). The full fallback and production
  rules (R-CNT-10) and G-MOCK arrive in S1.1.
- **Vitest arrives in S0.1 as a plain runner** so that S0.2a can work test first. Until G-UNIT
  lands in S0.3a, the gate scripts' tests run locally only.
