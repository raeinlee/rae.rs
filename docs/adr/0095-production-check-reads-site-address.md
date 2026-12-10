# ADR-0095: The production check reads the site's address and starts on any Workers Build

- Status: Proposed in the `gate-change/m1-qa` PR (owner-directed `gate-change`). Accepted when
  the owner merges it.
- Date: 2026-12-11
- Records: the owner's gate-change for QA F1 (`docs/qa/M1.md`, `docs/plan.md`). Amends: ADR-0026
  decision 2 (the host it checks, what starts it, the scenarios it runs). Follows: ADR-0093,
  ADR-0094.

## Context

The M1 QA run (F1) found that the `production` workflow had not checked production since the
deploys moved to the Worker `rae-rs`:

- It started only after the check named `Workers Builds: personal`. Cloudflare now names its check
  after `rae-rs`, so every run after a merge was skipped.
- Its `SITE_URL` was a second copy of the address, still `https://personal.r-lee-intl.workers.dev`,
  which serves the M0 page. The daily runs tested that old host, and failed.
- It ran only the header and baseline scenarios, so nothing followed the links the site publishes.

S1.10 (ADR-0094) moved `SITE_ADDRESS`, the one place the address is set, to
`https://rae-rs.r-lee-intl.workers.dev/`, and added the scenario "The deployed site's own links
lead to its pages". The verifier's instructions (`.claude/agents/verifier.md`) also named the old
host.

## Decision

1. **The workflow reads the address from the repository.** A step imports `SITE_ADDRESS` from
   `src/lib/page/feeds.ts` with Node and sets `SITE_URL` to its origin. The workflow names no host,
   so S7.3's change to that one line moves the check too.
2. **Any successful `Workers Builds: …` check starts it**, on `master`'s newest commit as before
   (`startsWith(github.event.check_run.name, 'Workers Builds: ')`). A renamed Worker no longer
   silences the check.
3. **It runs the scenarios `pnpm test:deployed` runs**: the header and baseline scenarios and
   `features/site/deployed-links.feature`. The workflow still calls Playwright directly, because
   `package.json` is not owner-controlled (ADR-0002 §5).
4. **A gate test keeps this so** (`gates/tests/production-workflow.test.ts`): the workflow names no
   `workers.dev` host and its address step prints `SITE_ADDRESS`'s origin; the start condition
   is the one above; its feature files equal those of `test:deployed`.
5. **The verifier reads the same setting.** Its instructions print `SITE_ADDRESS` with the same
   Node import, so it doesn't read the code around it (black box) and there is no second copy.
6. **G-REDACT is unchanged.** QA F4 (a redacted name reaching `dist/`) is fixed elsewhere: S1.11's
   build check stops the leak, S2.8 makes G-REDACT read the names from the mock and sample trees
   and check every build, and S5.4's `publish` profile checks the real candidate (R-CNT-08).

## Consequences

- The check runs after every deploy of `master` again, against the host the site's links name. It
  finds a broken link when pointed at the old host (the PR shows the run).
- A production check and the site's links can't disagree about the host: both come from the same
  line.
- Any Workers Build on `master`'s newest commit starts it. After S7.2, the engineering Worker
  `rae-rs-engineering` builds `master` and production is a direct upload with no such check
  (ADR-0093). The check then starts after the engineering build, which may precede the
  production upload; the daily run and a manual run still cover production. S7.2 revisits what
  starts the check.
- The address step depends on Node importing a `.ts` file without a build step, which the pinned
  Node (`devEngines`) does. If that stops working, the step fails and the check goes red; it
  doesn't silently test another host.
