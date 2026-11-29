# ADR-0008: The hello-world page, acceptance tests and the no-JS gate

- Status: Proposed in the S0.4a PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.4a (`m0/s0.4a-acceptance`)

## Context

S0.4a adds the first page, the first feature file, and two gates (§6.1):

- G-BDD: 100% of scenarios pass against the built site in Chromium, WebKit and Firefox.
- G-NOJS: with JavaScript disabled, the main content is visible on every route.

`docs/plan.md` asks for an ADR on the local server the tests use, and says the browser list lives
in `gates/` or is checked against it (ADR-0002 §7). ADR-0004 adds that G-BDD must reject the tags
that make `playwright-bdd` skip a scenario. The route finder, `gates/scripts/routes.ts`, locks on
merge, so it handles every route shape in R-CNT-02 now.

## Decision

### 1. The page and its copy

- `src/pages/index.astro` and `src/pages/404.astro` share a shell, `src/components/Page.astro`.
  The shell sets `lang`, the title, a viewport that allows zooming, the `main` landmark, and a
  footer with the mock-content marker (R-CNT-10).
- Every string comes from `src/content/_mock/site.yml` (`mock: true`) through
  `src/lib/content/site.ts`. The loader names every missing or empty string, so a page can't
  render with a blank. S1.1 adds the owner's `site.yml` and the fallback rules.
- The loader reads YAML with `yaml` 2.9.1, a development dependency already named in ADR-0004. It
  runs only at build time, so nothing reaches visitors.

### 2. Biome and `.astro` files

Biome 2.6.9 reads only the frontmatter of an `.astro` file, not its template. A name imported or
declared in the frontmatter and used only in the template therefore counts as unused. Biome's safe
fix, which the Stop hook's `pnpm fix` applies, would then delete the import and break the page.

Biome's `html.experimentalFullSupportEnabled` setting reads the whole file, and with it these
warnings go away (checked on these three files). The setting belongs in `gates/biome.base.json`,
which is locked, so this slice doesn't change it. Until the owner does, each `.astro` file starts
with two file-level suppressions, `noUnusedImports` and `noUnusedVariables`, citing this ADR.
G-SUPPRESS lists each one. Once the setting is on, a later slice removes them.

### 3. The server the tests use

Playwright starts `astro preview` against `dist/` on `127.0.0.1:4399`, or on `SITE_PORT` when set.
Astro's preview server answers an unknown address with `404.html` and status 404, as Cloudflare's
`404-page` handling does (checked in Astro 7.4.13's `vite-plugin-astro-preview.js`).

- **Port 4399, not Astro's default 4321,** which a developer's own preview server may hold.
- **`--ignore-lock`.** Astro 7 allows one preview server per project and records it in a lock file.
  Without this flag, a background preview server that was already running (one was, on
  `127.0.0.1:4321`, while this slice was built) made the test server exit at once.
- **Started by the pinned Node**, the one running Playwright (`devEngines`, ADR-0001), with no
  `pnpm` wrapper in between, so stopping it stops the server.
- **Never reused.** The tests never use a server that is already running, so they always test the
  `dist/` just built.

S0.9a switches to `wrangler dev` with the deploy config.

### 4. Routes: `gates/scripts/routes.ts`

- A file `<dir>/index.html` is the page `/<dir>/`. Any other `<name>.html` is the page `/<name>`,
  which is how Cloudflare serves it. The top-level `404.html` is the not-found page. Every other
  file (`/posts/<slug>.md`, `/chain.json`, `/rss.xml`, the sitemaps, `/robots.txt`, `/_astro/…`) is
  a route of kind `file`, for G-HEADERS.
- `_headers` and `_redirects` are Cloudflare settings, never served, so they are not routes.
- Links are skipped, so nothing outside `dist/` is ever listed. Names are percent-encoded.
- A missing `dist/`, or one with no page, is an error, so a gate can't pass by finding nothing.

### 5. Playwright and `playwright-bdd`

`playwright.config.ts` defines one project per engine and gate, `bdd-<engine>` and `e2e-<engine>`,
for Chromium, Firefox and WebKit. `playwright-bdd` generates tests from `features/**/*.feature`
into `.features-gen/` (ignored by git), with steps in `tests/bdd/steps/`. Steps read expected copy
through the loader.

The config is not owner-controlled. So the gates don't trust it; they check results.
`gates/scripts/playwright-gate.ts` runs Playwright with a JSON report and fails unless:

- **G-BDD:** each of the three `bdd-` projects ran as many tests as the feature files hold scenarios
  (Gherkin pickles, outline rows included), and every test passed. A scenario left out of a project,
  filtered by a tag, skipped for a missing step, or passed only on a retry fails the gate. So does
  any scenario tagged `@skip`, `@fixme`, `@only` or `@fail` (ADR-0004), and a project that isn't
  one of the three engines.
- **G-NOJS:** each of the three `e2e-` projects ran `tests/e2e/nojs.spec.ts` once for every page in
  `dist/` (named by its address), and every test passed. The spec turns JavaScript off and needs a
  visible `main` with visible text. The not-found page is checked at an unknown address.

The browsers are installed by the gate into `.cache/tools/ms-playwright`, which CI caches
(ADR-0002 §5). On Linux in CI, the install adds the system libraries the browsers need.

### 6. Feature file

`features/site/baseline.feature` holds three scenarios tagged early (G-TRACE enforces them when M1
closes): R-CNT-09 (the home page without JavaScript), R-NFR-04 (pinch zoom is never disabled,
checked on every page in `dist/`), and R-CNT-02 (an unknown address answers 404 with the not-found
page). Each describes behavior that stays true after M1 replaces the page (design rule 5).

A viewport stops zooming when it sets `user-scalable` to `no` or `0`, or `maximum-scale` below 2,
axe's threshold for the same rule.

## Consequences

- A new page needs no gate change: G-NOJS and the zoom scenario find it in `dist/`.
- A new scenario needs no gate change: G-BDD counts it.
- `.astro` files carry two suppressions each until the owner turns on Biome's full Astro support.
