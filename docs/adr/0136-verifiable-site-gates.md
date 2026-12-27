# ADR-0136: The gates on the verifiable site

- Status: Proposed in its `gate-change` PR (`gate-change/verifiable-site-gates`). Accepted when the owner
  merges it.
- Date: 2026-12-28
- Requirements: R-CRY-06, R-CRY-17, R-CRY-03, R-NFR-06, R-NFR-08, R-CNT-10; none changed
- Change: whitepaper 0.21.3, §6.1 (G-LH's row)
- Builds on: ADR-0022 (G-REPRO), ADR-0034 (G-MOCK), ADR-0099 (the reference verifier's timing), ADR-0133 (a
  check earns its place), ADR-0135 (the fixture chain in the build)

## Context

Since S4.1 every preview build carries a TEST chain, a manifest and its documents, and since S4.2 there are
two Worker configurations. No gate looked at any of them. S4.3a and S4.3b add those checks before the pages
that show the chain.

## Decision

1. **G-CHAIN runs the site's own verifier over `dist/`,** on the bytes a visitor gets (§4.4.7). It adds two
   checks the algorithms leave to their caller:
   - no document is served that the tip doesn't commit: otherwise a page could offer one that no block backs;
   - `/chain.json` lists exactly the records served one by one (§4.4.8).
2. **G-CHAIN doesn't read the pin.** §6.1 says "with the pin once it exists", but the pin names the
   production chain, and every engineering build carries a TEST chain with another genesis. With the pin,
   G-CHAIN would fail every PR after launch. The publication gate checks the pin on the real candidate.
3. **G-HEADERS checks `wrangler.jsonc` and `wrangler.production.jsonc`** by the same rules.
4. **G-MOCK looks for the TEST key** in the production build of the sample site: its public half, which the
   genesis of every TEST chain names, and its seed. This replaces its search for the blocks of
   `ledger/fixtures/chain.json`, a file from an earlier design that never existed, so that search never
   checked anything. A key file it can't read fails the gate.
5. **G-REPRO's second build has no network:** `unshare` on Linux, `sandbox-exec` on macOS. §6.1 asks for it
   on Linux only; on macOS too, a developer sees the failure before CI does. On any other system the gate
   fails, rather than pass without the check.
   - Ubuntu stops ordinary users from making a network namespace, so a workflow step lifts that on the
     runners that run G-REPRO. They exist for one job. The other way, `sudo` for the build itself, would run
     it with another environment and put CI's token on a command line.
6. **A build in a clean copy never installs packages first.** pnpm took a copy's `node_modules` for an
   outdated one and ran an install, which followed the links and rewrote the commands in the repository's own
   `node_modules/.bin`. They then pointed into a copy that was deleted, and broke. It happened when a gate
   script was started directly with `node`; under `pnpm exec`, as the gauntlet runs them, pnpm turns the
   install off itself. The setting now goes in the copy, so it holds for everything that builds there.
7. **G-LH measures `/verify/`** once it exists, with the settings and limits it already has. It is the page
   with the most script a visitor needs.

## Self-tests

One new patch for each check: G-CHAIN, G-HEADERS, G-MOCK and G-REPRO. Two changes have none (ADR-0133):

- **Installing in a copy** (6) isn't something a gate looks for. A unit test builds in a copy and fails if
  pnpm installed anything.
- **`/verify/` in G-LH** (7) is one more page under checks whose patch exists. A unit test holds the list.

G-LH's patch is rebuilt with the same change. S4.8 moved the lines it edits, so it no longer applied, and the
nightly failed on it (run 52094918530).

## Consequences

- **An ordinary PR's CI** gains G-CHAIN, which takes under a second. G-LH's page costs about 30 seconds, from
  the PR that adds `/verify/` on.
- **A `gate-change` PR and the nightly** prove four more patches.
- A build that comes to need the network fails G-REPRO. That is the point: a publication builds with none
  (§4.6.2).
