# ADR-0021: Cloudflare takes Node from `.node-version`

- Status: Proposed in the S0.9a follow-up PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Slice: S0.9a follow-up (`m0/s0.9a-preview-node`)
- Amends: ADR-0019, decision 6 and its first consequence.

## Context

ADR-0019 set Node for Cloudflare's builds with the dashboard variable `NODE_VERSION=26.13.1`.
Production builds picked it up, but the preview build of genesis PR #25 did not. Its deploy step
(`npx wrangler preview`) ran on the build image's default Node 24.22.1, and npm refused to run
because `devEngines` in `package.json` pins 26.13.1 (`EBADDEVENGINES`). So a dashboard variable
doesn't reliably reach every kind of build.

## Decision

1. A `.node-version` file at the repository root names the Node version. Cloudflare's build image
   reads it to choose Node, for production and preview builds alike.
2. A unit test (`tests/unit/hosting/node-version.test.ts`) fails unless `.node-version` names
   exactly the version in `devEngines`. A Node upgrade changes both files in one PR, and the test
   catches one without the other.
3. The dashboard's `NODE_VERSION` stays until this PR's own preview build passes. Preview builds
   don't get that variable, so a passing preview shows Cloudflare read `.node-version`. Then the
   owner deletes `NODE_VERSION` from the dashboard, so the repository is the only place the
   version is set.

## Consequences

- The Node version lives in two files in the repository, kept equal by a test, and in no
  dashboard setting.
- If this PR's preview build fails the same way, `.node-version` is not enough, and the deploy
  commands must change instead (for example to `pnpm exec wrangler ...`). That would be a new
  decision.
