# ADR-0073: Three build modes, and the owner's private preview

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §3.1 (R-CNT-10), §3.6 (R-PUB-04), §4.6
- Supersedes: ADR-0033 §1 to §3 in part. `SITE_ENV` gains a third value, and the mock fallback
  moves from the content loader into the step that prepares the build's single content root.

## Context

The owner needs to see drafts rendered before publishing them. Today drafts are hidden from
every build, and the only previews are public. Engineering previews must never contain real
content, and production must never contain drafts or mock content.

## Decision

1. **Three modes, set by `SITE_ENV`:**

   | Mode | Reads | Where it runs | Served |
   |---|---|---|---|
   | `production` | the publishable tree only | the Owner account, from the adopted code | the production Worker |
   | `private` | the publishable tree and `drafts/`; a missing type falls back to `src/content/_mock/`, with the mock marker | the Owner account, from a clean extract | `127.0.0.1` only, behind an unguessable base path |
   | `preview` | `src/content/_mock/` only | engineering CI and the Engineering account | the engineering Worker |

   An unset `SITE_ENV` still means `preview`, and any unknown value stops the build.
2. **The build reads a single content root.** A preparation step writes the documents a mode
   allows into it. The build never chooses between real and mock folders itself.
3. **In `private` mode, drafts are listed in a sidecar, `preview.json`,** and rendered with a
   marker worded in `site.yml`. The documents themselves are byte-identical to what would be
   published. A build outside `private` mode refuses `preview.json`.
4. **The private preview is served on `127.0.0.1` under an unguessable base path** that never
   appears on a command line, with a host check. It is never deployed. Any account on the Mac
   can reach localhost, so the path is the control (ADR-0068).

## Consequences

- The owner reviews drafts exactly as they will be published, without a public preview.
- The mock fallback no longer mixes into production or into the content loader.
- Previews made by engineering show only mock content, as today.
