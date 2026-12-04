# ADR-0058: Five self-test patches rebuilt for the S1.3d home page and page shell

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-05
- Change: `gate-change` (`gate-change/selftest-patches-s1.3d`), directed by the owner.
- Follows: ADR-0002 (gauntlet and self-test patches), ADR-0055 (home page and navigation).

## Context

S1.3d rewrote `src/pages/index.astro` (the home page's sections) and `src/components/Page.astro`
(the navigation). Five self-test patches edit those files, and they no longer apply:
`G-BDD--empty-home-main`, `G-DEPS--shipped-mpl-package`,
`G-JS--home-script-imports-large-dependency`, `G-LH--render-blocking-script` and
`G-NOJS--home-rendered-by-client-js`. G-SELF reports each as broken, so the nightly run and every
`gate-change` PR are red (first seen on PR #26).

## Decision

1. **Same problem, today's files.** Each patch makes the change it made before, against the
   current files. Four only gain new context lines.
2. **G-NOJS empties more of the page.** G-NOJS fails only when `<main>` shows no text with
   JavaScript off. The home page now has sections after the intro, so moving only the heading and
   intro into a client script would leave text behind and the gate would pass. The patch now
   replaces all of `<main>`'s content with the script that writes the heading and intro, and its
   description says so.
3. **Proved once each, locally:** apply, `node gates/run.mjs --only <gate>`, revert. Every gate
   failed for the patch's reason (see the PR).

## Consequences

- G-SELF can pass again: on this PR, then nightly once it merges.
- Any slice that rewrites the home page or the page shell breaks these patches again. That slice's
  PR can't fix them (`gates/` is locked), so the owner's next `gate-change` PR rebuilds them.
