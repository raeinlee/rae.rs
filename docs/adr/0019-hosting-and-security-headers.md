# ADR-0019: Hosting on Cloudflare Workers Static Assets, and the security headers

- Status: Proposed in the S0.9a PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.9a (`m0/s0.9a-hosting`)

## Context

D-5 puts the site on Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
integration (Workers Builds), with no deploy secrets in GitHub. R-NFR-06 requires a content
security policy without `unsafe-inline` for scripts, HSTS, `X-Content-Type-Options`,
`Referrer-Policy` and `Permissions-Policy`, and OD-4 makes them a hard requirement on the 404 page
too. G-HEADERS is "a test on the deploy config".

The owner connected the repository before this slice landed, and the first two `master` builds
showed two things the spec doesn't cover:

- **Node.** `package.json` pins Node 26.13.1 in `devEngines`. pnpm downloads that version for the
  build command, but the deploy command (`npx wrangler deploy`) runs under npm on the build
  image's default Node (24), and npm refuses to run (`EBADDEVENGINES`).
- **No config means auto-setup.** With no `wrangler.jsonc`, wrangler detects Astro and runs
  `astro add cloudflare`, which adds a Worker script that renders pages on the server. Cloudflare
  does not apply `_headers` to responses a Worker makes, so that setup would drop every security
  header. It failed on that build only because an install step errored.

## Decision

1. **Deploy config.** `wrangler.jsonc` names the Worker `personal` (the name in the dashboard)
   and serves `./dist` as static assets with `not_found_handling: "404-page"`, which answers
   unknown addresses with `404.html` and status 404. It has no `main`, so there is no Worker
   script and every response is a static asset. Its presence also stops wrangler's auto-setup.
2. **Headers.** `public/_headers`, which Astro copies into `dist/`, sets all five headers on
   `/*`, so they apply to every file and to the 404 response:
   - CSP: `default-src 'none'`, then only what the site uses from itself: `script-src 'self'`,
     `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src`, `connect-src` and
     `manifest-src 'self'`; plus `base-uri 'none'`, `form-action 'none'` and
     `frame-ancestors 'none'`.
   - Styles keep `'unsafe-inline'` because Astro inlines small stylesheets into each page.
     R-NFR-06 constrains scripts only. Replacing it with style hashes is possible later, but not
     needed now.
   - HSTS for one year with `includeSubDomains`, `nosniff`, `strict-origin-when-cross-origin`,
     and a `Permissions-Policy` that turns off camera, microphone, location, payment and USB.
3. **G-HEADERS** (`gates/scripts/headers.ts`) runs on the built site:
   - `wrangler.jsonc` serves `./dist` with the 404 page, and has no `main` (nor in any `env`) and
     no `run_worker_first`.
   - It reads `dist/_headers` the way Cloudflare does: every matching rule applies, `*` matches
     anything and `:name` one segment, a header set twice is joined with a comma, and `! Name`
     removes one. Then it checks the headers of every path the site serves, plus an address it
     doesn't (the 404 response).
   - Each header must be present and say something useful. The CSP allows no `'unsafe-inline'`
     in any directive that governs scripts, and allows scripts only from `'self'` or by hash, so
     a third-party script source fails too. HSTS lasts at least a year. `X-Content-Type-Options`
     is `nosniff`. The referrer policy never sends full addresses to other sites.
     `Permissions-Policy` is not empty.
   - Self-test patch: remove HSTS from `public/_headers`.
4. **Acceptance tests run on `wrangler dev`** (replacing ADR-0008's `astro preview`). Playwright serves `dist/` with
   `wrangler dev` and `wrangler.jsonc`, which runs Cloudflare's own runtime (`workerd`) locally.
   The scenarios see the same `_headers` and 404 handling as the host, and check served
   responses with the same rules as G-HEADERS. Telemetry is off for test runs.
5. **`wrangler` is a pinned dev dependency (4.169.1).** The deploy command `npx wrangler deploy`
   then uses this version, not the latest. pnpm blocks the install scripts of `esbuild` and
   `workerd` by default, and a frozen install fails while they are undecided.
   `pnpm-workspace.yaml` denies both (`allowBuilds: false`). Their scripts only check that the
   platform binary is installed, which pnpm already does through optional dependencies, and
   `wrangler dev` runs without them. So no third-party install code runs.
6. **Build variables (dashboard).** `NODE_VERSION=26.13.1`, so the build image installs the same
   Node that CI uses, before both the build and the deploy commands. pnpm comes from
   `packageManager`. `SITE_ENV=preview` on every build, production included, until launch
   (S7.3). Nothing reads `SITE_ENV` yet. When the first code does (G-MOCK, M1), a missing value
   must mean `preview`, so a build without the variable can never be a production build.
7. **Dashboard steps** live in `docs/ops/hosting.md`. Agents never handle Cloudflare credentials.

## Consequences

- The Node version is set in two places: `devEngines` in `package.json` and the dashboard's
  `NODE_VERSION`. A Node upgrade must change both. `docs/ops/hosting.md` says so.
- The preview's response headers are checked by the scenarios on `wrangler dev`, not on
  Cloudflare itself. The slice's PR shows them on the real preview once, by hand (OD-4).
- A Worker script can't come back quietly: G-HEADERS fails on `main` or `run_worker_first`.
