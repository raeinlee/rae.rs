# ADR-0026: Previews are exempt from the 404-header rule; production is checked after deploy

- Status: Proposed in the S0.12 PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.12 (`m0/s0.12-preview-404-headers`)
- Records: owner decision OD-9 (2026-12-01). Amends: ADR-0025, on how previews serve unknown
  addresses.

## Context

The M0 QA run (`docs/qa/M0.md`, F1) found that a Cloudflare preview answers an unknown address
differently from production:

- A browser page load (`Sec-Fetch-Mode: navigate`) gets `404.html` with status 404 and every
  `_headers` header, as in production.
- Any other request (curl, `fetch`, a crawler, Playwright's `request`) gets status 404 with the
  9-byte body `Not found` and none of the headers. Version URLs behave the same.
- Production answers both kinds with `404.html` and all 5 headers.

Cloudflare's documentation (developers.cloudflare.com: Workers Previews, its configuration and
limitations, static asset routing, custom headers and compatibility flags, read 2026-12-01) does
not describe this and offers no setting for it. The `previews` block cannot override `assets`,
`compatibility_date` or `compatibility_flags`. The only fix in the repository would be a Worker
script, which would change production too, and which G-HEADERS forbids. ADR-0025 assumed a
preview handles 404s exactly as production does; that holds for browser page loads only.

The gauntlet didn't catch it because G-BDD and G-HEADERS test a local `wrangler dev` copy of the
host, never a deployed site.

OD-4 makes the 404 headers a hard requirement that no ADR can waive. The owner decided (OD-9) to
exempt previews and to check production instead.

## Decision

1. **Previews are exempt** from OD-4's 404-header rule for requests that are not browser page
   loads. Every other check on a preview still applies.
2. **Production is checked.** `.github/workflows/production.yml` runs
   `features/site/security-headers.feature` and `features/site/baseline.feature` against the
   production address (`https://personal.r-lee-intl.workers.dev` until the custom domain, S7.3),
   in Chromium, Firefox and WebKit:
   - after Cloudflare's "Workers Builds: personal" check succeeds on `master`'s newest commit,
     that is, once a merge has deployed (a GitHub `check_run` event; the workflow only runs from
     the default branch);
   - daily at 05:29 UTC, to catch a change on Cloudflare's side;
   - by hand.
   A failure uploads the test results and shows as a failed check on `master`'s newest commit;
   GitHub emails the owner when a scheduled run fails. The workflow doesn't open an issue: only
   `gate-report.yml` may write to issues or PRs (`gates/tests/gate-comment.test.ts`), and changing
   that rule would be a `gate-change`.
3. **The tests can target a deployed site.** With `SITE_URL` set to an http or https origin,
   `playwright.config.ts` targets it and starts no local server. Without it, nothing changes for
   the gates. A unit test (`tests/unit/hosting/deployed-target.test.ts`) keeps both behaviors.
   `SITE_URL=<url> pnpm test:deployed` runs the same scenarios by hand.
4. The scenarios are reused unchanged, because they already send non-browser requests to an
   unknown address. No feature file changes.

## Consequences

- A header problem in production is found within minutes of the deploy, or within a day if it
  comes from Cloudflare, not before the merge. The gauntlet still checks the deploy config and a
  local copy of the host on every PR.
- A preview can't prove the 404 headers for non-browser requests. Reviewing a preview with a
  browser still shows them.
- The workflow is owner-controlled once merged. Changing what it checks, or the production
  address at S7.3, is a `gate-change`.
- A `check_run` run starts for every check on every commit, and almost all of them skip in
  seconds. The deploy check of an older `master` commit is skipped too, because the newest
  commit's run covers what production serves.
- If Cloudflare changes the preview behavior, the exemption can be dropped by pointing the same
  scenarios at the preview URL.
