# ADR-0087: The browser gates run in the pinned CI image

- Status: Proposed in the `gate-change/ci-image-pin` PR (owner-directed `gate-change`, part B of
  2). Accepted when the owner merges it.
- Date: 2026-12-09
- Related: ADR-0086 (the image), ADR-0009 (baselines made in CI on Linux), ADR-0013 (what a
  `gate-change` PR may carry), ADR-0015 (G-VIS on Linux only), ADR-0059 and ADR-0060 (the jobs),
  ADR-0066 (the one-time baseline refresh this trial avoided).

## Decision

### 1. Which jobs

`lighthouse`, `bdd`, `pages`, `selftest-bdd`, `selftest-lh`, `selftest-a11y` and
`selftest-pages` run in `ghcr.io/raeinlee/rae.rs-ci`, pinned by digest in `gauntlet.yml` (the
`in_image` matrix flag). `rest` and `selftest-rest` stay on the bare runner. They open no browser,
and `rest` holds G-REPRO, whose network-free build has always run there.

### 2. Who the container runs as: `--user 1001`

As root, git refused the checkout (`fatal: detected dubious ownership`), because the runner's user
owns the workspace it mounts. The job container therefore runs as user 1001, as Playwright's own
GitHub Actions example does. That user owns the workspace and `$HOME` (`/github/home`), so git
trusts the checkout, and no browser runs as root in another user's home. Chromium's sandbox stays
off as before (Playwright's default in a container; `--no-sandbox` in `gates/lighthouserc.json`).
`--ipc=host` gives Chromium the shared memory it needs.

- **The assumption:** 1001 is the user ID of GitHub's hosted runner. GitHub doesn't promise it.
  If it changes, every image job fails at once with the same git error. Nothing passes quietly.
- The image has no named user 1001 (`uid=1001(1001) gid=0(root)`). No gate needed one.

### 3. Installing in the image

`playwright-gate.ts install` reads `RS_RAE_CI_PLAYWRIGHT`, which only the image sets (ADR-0086
§1):

- **Unset:** as before. On Linux in CI, `--with-deps` installs the system libraries.
- **An exact version equal to the installed `@playwright/test`'s:** browsers only, from the cache.
- **Anything else** (a range, an empty value, another version, or no readable installed
  version): the install fails, installs nothing, and says to rebuild the image and pin its digest.
  So the image and `package.json` can't drift apart unnoticed (ADR-0086 §3).

### 4. The trial: baselines unchanged

The first trial (run 48282003086) ran in an image with only the fonts Playwright selects:

- G-VIS failed on 37 of 204 screenshots, by 0.10% to 0.97% of pixels.
- G-BDD's late-font scenarios saw the header move 24 px in Firefox.

A diagnostic run (48285635633) traced both to the system's fallback fonts. On the runner they
are DejaVu (with Lato also installed); in that image they fell to WenQuanYi Zen Hei. Part A.2
added `fonts-dejavu-core`, `-extra`, `-mono` and `fonts-lato` to the image (ADR-0086 §1). They
were built in at the runner's exact versions.

The second trial (run 48291142348, image `sha256:a8866997…cc8d0`) passed every gate with the
baselines untouched:

- **G-VIS:** passed on all 204 screenshots (17 pages, both themes, 375 and 1280 px, in
  Chromium, Firefox and WebKit), with no baseline file changed.
- **G-BDD** (76 scenarios), **G-A11Y**, **G-FIT** and **G-NOJS:** passed.
- **G-LH:** passed. Performance 100, SEO 100, TBT 0 ms and CLS 0 on every page, as on `master`.
  LCP was within 2 ms of `master`.
- **G-SELF:** all five jobs caught every patch.

No `snapshot-update` PR or ADR-0066-style exception was needed.

### 5. The tool cache inside the image

The image has no `zstd`, so `actions/cache` compresses with gzip there. Caches the bare runner
saved with zstd are a different cache version, and the image jobs don't see them. So the first run
of each image job on a ref downloads the browsers and saves them, and later runs restore them. That
happens once per job: on this PR, then on `master` after the merge. The `rest` jobs keep their
caches as before. Adding `zstd` to the image was left out, because sharing caches with the bare
runner isn't needed.

## Consequences

- The browser jobs no longer download system packages from Ubuntu's mirror. The fonts and
  libraries the screenshots are drawn with change only when the pinned digest changes (P6).
- A change to the image is a Dockerfile change, merged to `master`, followed by a `gate-change`
  PR that pins the new digest. That PR's gauntlet shows what the image changes.
- `nightly.yml` still runs G-SELF on the bare runner. Moving it into the image is a follow-up
  `gate-change`.
