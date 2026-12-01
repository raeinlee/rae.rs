# ADR-0028: The not-found page's own addresses redirect to an unknown address

- Status: Proposed in the S0.15 PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.15 (`m0/s0.15-404-status`)
- Fixes: M0 QA failure F4 (`docs/qa/M0.md`); owner decision OD-10 (fix, don't accept).

## Context

Astro builds the not-found page as `dist/404.html`, and Cloudflare serves that file with status 404
for unknown addresses (`not_found_handling: "404-page"`, ADR-0019). But the file is also an
ordinary asset: `/404.html` redirects to `/404` (Cloudflare's default `html_handling`), which
serves it with status 200. Search engines and link checkers would take it for a real page
(R-CNT-02, R-NFR-05).

The file can't be renamed, because Cloudflare looks for `404.html`. Turning `html_handling` off
would also stop `/` from serving `index.html`.

## Decision

`public/_redirects`, which Astro copies into `dist/`, sends `/404` and `/404.html` to
`/no-page-lives-here/` with a 302. No page has that address, so Cloudflare answers it with the
not-found page and status 404. Cloudflare applies `_redirects` before serving assets, and
`wrangler dev` does the same, so G-BDD tests the real behavior.

`features/site/not-found-status.feature` checks that both addresses end at status 404 with the
not-found heading, in all three browsers.

## Consequences

- No address serves the not-found page with status 200.
- The redirects carry the `_headers` security headers, as the R-NFR-06 scenarios check.
- `/no-page-lives-here/` must never become a page. A page there would turn the redirect target
  into a 200 again, and the scenario would catch it.
