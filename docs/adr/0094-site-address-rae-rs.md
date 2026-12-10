# ADR-0094: The site's address is `https://rae-rs.r-lee-intl.workers.dev/` until the domain

- Status: Proposed in the S1.10 PR. Accepted when the owner merges it.
- Date: 2026-12-11
- Slice: S1.10 (`m1/s1.10-site-address`)
- Records: owner decision (2026-12-10). Amends: ADR-0062 decision 1 (the address's value; it
  stays set in one place). Follows: ADR-0093 (the Workers `rae-rs` and `rae-rs-engineering`).

## Context

The M1 QA run (`docs/qa/M1.md`, F1) found that every address the site publishes about itself
(canonical links, `og:url`, JSON-LD, the feed, the sitemap and `robots.txt`) pointed to
`https://personal.r-lee-intl.workers.dev`. `master` now deploys to the Worker `rae-rs`, and the
old address still serves the M0 page: there the sitemap and every post answer 404, so a crawler or
feed reader that follows the site's links finds nothing. `wrangler.jsonc` still named `personal`.
No test fetched the published links from a deployed host; G-BDD checks them in the built files
against the configured address only.

The owner decided (2026-12-10) that production is `https://rae-rs.r-lee-intl.workers.dev` until
the custom domain (S7.3), and that the address stays committed in one place, because it is part
of the published bytes (P6, R-NFR-08).

## Decision

1. **`SITE_ADDRESS`** in `src/lib/page/feeds.ts`, still the one place it is set (Q4, ADR-0062),
   is `https://rae-rs.r-lee-intl.workers.dev/`. S7.3 changes that line again.
2. **`wrangler.jsonc`'s `name` is `rae-rs`**, the Git-connected Worker (ADR-0093 decision 3).
3. **A scenario follows the published links** (`features/site/deployed-links.feature`, QA Step 2
   A10): robots.txt's sitemap, the sitemaps' pages, the feed's links and each page's canonical
   address. Each must answer, each page must name that same link as its canonical address, and
   every link must be at the address the site is served at.
   - Against a deployed site (`SITE_URL`, ADR-0026) the links are followed exactly as published.
   - Against G-BDD's local copy of the host, which stands in for `SITE_ADDRESS`, a link on that
     address is requested by its path, so the gate needs no network and passes for pages not yet
     deployed.
4. **`pnpm test:deployed` runs it** with the header and baseline scenarios, so the owner's check
   from a terminal and the `production` workflow can run the same three files.

## Consequences

- The scenario fails against production until this change is merged and deployed, then passes;
  it fails against the old host in any case. That is the slice's exit criterion.
- Preview builds keep publishing the production address (ADR-0062), so on a preview the
  scenario's links lead to production, not to the preview. It is meant for production only.
- The `production` workflow (`.github/workflows/production.yml`) and the verifier's instructions
  (`.claude/agents/verifier.md`) still name the old host and the check "Workers Builds: personal".
  They are owner-controlled: the owner's `gate-change/m1-qa` reads the address from this setting,
  starts on any successful "Workers Builds: …" check and runs this scenario.
