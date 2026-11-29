# ADR-0010: Lighthouse and JavaScript budgets

- Status: Proposed in the S0.5a PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.5a (`m0/s0.5a-perf-budgets`)

## Context

S0.5a adds two gates (§6.1):

- G-LH: R-NFR-01 on `/`, one post, `/work/`, `/chain/` and 404, with `@lhci/cli`. R-NFR-01 is
  Lighthouse on mobile, the median of 3 runs: performance ≥ 95, LCP ≤ 1.5 s, TBT ≤ 50 ms and
  CLS ≤ 0.01.
- G-JS: the R-NFR-02 budgets, gzipped, with `size-limit`.

`docs/plan.md` puts the settings in `gates/lighthouserc.json` and `gates/size-limit.json`, with
the limits read from `gates/thresholds.json`, and asks each gate to list the routes it skipped
because they are not built yet. Both gates lock on merge, so they must already handle every page
type R-CNT-02 lists. The spec leaves open which post is "one post", how the not-found page is
measured, what counts as a page's JavaScript, and how the hero island's own budget (R-ASC-09) is
measured.

## Decision

### 1. G-LH: what is measured

- **Pages:** `/`, the first post by address (`/posts/<slug>/`), `/work/`, `/chain/`, and the
  not-found page. A page that isn't in `dist/` yet is skipped, and the result names it under
  `skippedRoutes`. (ADR-0002 reserves the key `skipped` for a gate that skipped itself.)
- **The not-found page is measured at `/404.html`.** Lighthouse refuses to measure a page served
  with status 404 (`ERRORED_DOCUMENT_REQUEST`), and Lighthouse CI's own static server answers
  `/404.html` with status 200. The bytes are the same ones visitors get at an unknown address.
- **Runs:** Lighthouse CI 0.16.1 (`lhci collect`) runs Lighthouse 13.6.0 3 times per page, on its
  mobile profile with simulated throttling, using Playwright's Chromium from `.cache/tools`
  (installed by `playwright-gate.ts install`, as for the browser gates). Its server compresses
  responses with gzip, as Cloudflare does. Chrome runs with `--no-sandbox`, which GitHub's Linux
  runners need; it only ever opens this site.
- **SEO is checked too.** ADR-0004 put `lighthouse.seo` (R-NFR-05, SEO = 100) in
  `thresholds.json` for G-LH, and this gate locks now, so it checks SEO from the start. The
  hello-world pages scored 90 because they had no description, so every page now gets the site's
  description from `site.yml` unless it sets its own (`src/components/Page.astro`). The mock
  description is placeholder text. Per-page descriptions arrive with R-CNT-05 in M1.

### 2. G-LH: how it judges

- `gates/lighthouserc.json` holds only Lighthouse CI's collection settings. The gate passes it with
  `--config`, which turns off Lighthouse CI's search for another rc file.
- **The gate judges the raw Lighthouse reports, not `lhci assert`.** `lhci assert` would need the
  limits written a second time in `lighthouserc.json`, where they could drift from
  `thresholds.json` and escape the ratchet. Reading the reports also lets the gate check how they
  were made: each page must have exactly 3 runs, every run on the mobile profile with simulated
  throttling and without a runtime error. So a settings change can't loosen the gate unseen.
- **The median of the 3 runs** is compared with each limit: `lighthouse.performance`,
  `lighthouse.lcp`, `lighthouse.tbt`, `lighthouse.cls` and `lighthouse.seo`. Scores are converted
  from Lighthouse's 0 to 1 into 0 to 100 (ADR-0004 §3). A measurement missing from any run counts
  as not measured, and fails.
- **Lighthouse CI reads any `LHCI_*` environment variable as an option,** and
  `LHCITEST_MOCK_LHR` replaces Lighthouse with a fake result. The gate starts it with every
  variable whose name starts with `LHCI` removed.
- The reports are copied to `reports/lighthouse/`, which CI uploads.
- Lighthouse sends error reports to Sentry only if someone allows it at a prompt, and it asks only
  in an interactive terminal outside CI (`cli/sentry-prompt.js`, 13.6.0). Lighthouse CI runs it
  with its output piped, so it never asks, and nothing is sent.

### 3. G-JS: a page's JavaScript

For each page in `dist/` (the route finder, ADR-0008), the gate counts everything the page can
run:

- `<script>` elements, external and inline, of any type except data types (JSON, `importmap`,
  `speculationrules`). A script of an unknown type counts, because a script can still run it.
- `<link rel="modulepreload">` and `<link rel="preload" as="script">`.
- The `component-url`, `renderer-url` and `before-hydration-url` of Astro islands.
- Event handler attributes (`onclick` and the like) and `javascript:` links.
- Every module those scripts import, statically or dynamically, found with TypeScript's
  `preProcessFile`, followed until no new file appears.

Scripts inside comments, or markup inside scripts and styles, are not counted. A script the gate
can't measure fails it: one from another origin (R-NFR-06 forbids third-party scripts), one missing
from `dist/`, a bare package name left in a module, or a `data:` URL.

**Size:** every file gzipped at level 9, summed, as size-limit 14.3.0 measures with `gzip: true`
(`@size-limit/file`). Inline code is measured the same way. 1 kB is 1000 bytes (ADR-0004 §3).

### 4. G-JS: budgets by page type

`gates/size-limit.json` lists page types: each with routes (`*` is one path segment) and the
limits it must meet. A page takes the first type that matches it.

| Type | Routes | Limits |
|---|---|---|
| home | `/` | `js.home`, `js.heroIsland` |
| posts | `/posts/`, `/posts/*/` | `js.static` |
| work | `/work/`, `/work/*/` | `js.static` |
| about | `/about/` | `js.about`, also counting any file named `*bitmask*` |
| chain | `/chain/` | `js.static` |
| verify | `/verify/` | `js.verify` |
| key | `/key/` | `js.static` |
| search | `/search/` | `js.search` |
| 404 | `/404.html` | `js.notFound` |
| any other page | | `js.static` (0 kB) |

- **A page no type names gets 0 kB,** so a new page can't ship JavaScript without a
  `gate-change` PR that gives it a budget.
- **The hero island (R-ASC-09, 12 kB).** R-CNT-02 puts no other island on `/`, so all of the home
  page's JavaScript is checked against `js.heroIsland` as well as `js.home`. That counts the
  island's share generously, never too little. If the two limits ever differ, the stricter one
  holds.
- **The globe's bitmask** counts toward `/about/` (R-NFR-02, "including bitmask") even if the page
  fetches it as data instead of importing it: `alsoCount` adds files in `dist/` whose path matches
  `**/*bitmask*`.
- **The search index** isn't counted (R-NFR-02, "plus index") as long as `/search/` fetches it as
  data. If M6 ships the index as a JavaScript module, it counts, and the budget needs a
  `gate-change`.
- size-limit's own config format lists files, not pages, so it can't express per-page budgets.
  `gates/size-limit.json` is therefore the gate's own format, and the gate calls size-limit
  through its JavaScript API.
- Page types with no page in `dist/` yet are listed under `skippedRoutes`.

### 5. Self-test patches (stand-ins)

- **G-LH:** every page gets 600 kB of JavaScript inline at the top of its `<head>` (455 kB
  gzipped). The median LCP goes from 0.6 s to 2.9 s and performance from 100 to 90.
- **G-JS:** a client script on `/` imports `bls12-381` from `@noble/curves` (72 kB, about 26 kB
  gzipped). It stands in for §6.4's hero-island patch, whose target arrives in S3.4.

Both patches change only `.astro` files, so no other gate notices them (G-COV measures `.ts`).

### 6. Dependencies

All development only. None reaches the built site.

| Package | Version | License | Why |
|---|---|---|---|
| `@lhci/cli` | 0.16.1 | Apache-2.0 | ADR-0001. Brings Lighthouse 13.6.0 (Apache-2.0). |
| `size-limit` | 14.3.0 | MIT | ADR-0001. |
| `@size-limit/file` | 14.3.0 | MIT | New here. size-limit 14 measures nothing without a plugin; this one measures files as they are, without bundling them again. |

Lighthouse 13.6.0 adds packages under licenses that are not on G-DEPS's list: `sentry` 0.50.0
(FSL-1.1-Apache-2.0, through `@sentry/node`) and `argparse` (PSF-2.0). S0.5c's license check
has to decide about them, with the others the tree already holds.

## Consequences

- G-LH adds about a minute to the gauntlet: 3 runs on each of today's 2 pages, about 10 s each.
- A new page is measured by both gates with no gate change. If its type has a budget of 0 kB, it
  can't ship JavaScript.
- The home page shares its 12 kB between the hero island and anything else it loads.
