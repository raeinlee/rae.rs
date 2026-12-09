# ADR-0086: A pinned CI image for the browser gates

- Status: Proposed in the `gate-change/ci-image` PR (owner-directed `gate-change`, part A of 2).
  Accepted when the owner merges it.
- Date: 2026-12-09
- Related: ADR-0001 (pinned versions, the `ubuntu-26.04` runner), ADR-0009 (baselines are made
  in CI on Linux), ADR-0015 (gates bound to a platform), ADR-0059 and ADR-0060 (the browser jobs).

## Context

Every browser job (`lighthouse`, `bdd`, `pages`, and the G-SELF jobs for those gates) runs
`playwright install --with-deps` (`gates/scripts/playwright-gate.ts`). On Linux in CI that calls apt
to install the engines' system libraries and fonts: 176 MB of packages from Ubuntu's mirror, on
every run, in every job. The browsers themselves come from the `.cache/tools` cache.

That download is the largest and least predictable part of these jobs:

| Run | Job | Job time | apt download | Tests |
|---|---|---|---|---|
| 48111214878 (master) | `bdd` | 51 min | 45 min 33 s | about 5 min |
| 48111214878 (master) | `pages` | 37 min | 4 min 25 s + 27 min 59 s | about 3 min |
| 48112635007 (PR #53) | `lighthouse` | 33 min | 4 min 59 s + 24 min 17 s | |
| 48112635007 (PR #53) | `pages` | 4.5 min | seconds | about 3 min |

Three of the six browser jobs in those two runs waited on a slow mirror. The required `gauntlet`
check waits for every job, so one slow download delays the whole run.

apt also installs whatever versions the mirror serves that day, including the fonts G-VIS's
screenshots are drawn with. Its baselines were made that way (ADR-0009). So a font update on the
mirror could change a screenshot with no change in the repository, which P6 (determinism) rules
out.

## Decision

### 1. The image

`.github/ci-image/Dockerfile` builds an image with only:

- **Base:** `ubuntu:26.04`, pinned by digest (the multi-platform index,
  `sha256:a8417def…10edd`). It is the runner's Ubuntu version (ADR-0001), so the libraries and
  fonts are the ones the baselines were made with, from the same release. Tags move, and digests
  don't.
- **git**, which `actions/checkout` needs to fetch the full history inside a container.
- **The system dependencies of Chromium, Firefox and WebKit**, from
  `playwright install-deps chromium firefox webkit`, run with exactly the `@playwright/test`
  version in `package.json`. The workflow reads that version, and Node's
  (`devEngines.runtime.version`), from `package.json` and fails unless each is an exact version.
  Node is downloaded only to run that command. It is checked against nodejs.org's
  `SHASUMS256.txt` and deleted afterwards. apt then removes the packages only that step needed
  (curl, xz-utils, and libatomic1 unless a browser library needs it).
- **The runner's fallback fonts:** `fonts-dejavu-core`, `fonts-dejavu-extra`,
  `fonts-dejavu-mono` and `fonts-lato` (added in part A.2, `gate-change/ci-image-fonts`). The
  runner image ships them, so the baselines were made with them. Part B's first trial, in an image
  without them, showed why they matter. A diagnostic run (48285635633) compared the runner, after
  `install-deps`, with the image. Every font package they share had the same version. But only the
  runner had DejaVu and Lato, and on the runner DejaVu is fontconfig's answer for `sans-serif`,
  `serif`, `monospace`, `system-ui`, Hebrew, Arabic and math symbols. In the image every one of
  those fell to WenQuanYi Zen Hei. G-VIS then differed on 37 of 204 screenshots (0.10% to 0.97%),
  all on pages with Hebrew, Arabic, math or CJK text or lists of them. G-BDD's late-font
  scenarios saw the header move 24 px in Firefox.

The image also sets one environment variable, `RS_RAE_CI_PLAYWRIGHT`, to the same Playwright
version. Labels can't be read from inside a container, but environment variables can, so this is
how the gates tell that they run in the image and which Playwright its libraries were chosen for
(added after part A's first build, in `gate-change/ci-image-env`).

The browsers are not part of the image. They stay in `.cache/tools`, as now, so a Playwright upgrade
doesn't need a new image to fetch them. The image records both versions as labels
(`rs.rae.ci.node`, `rs.rae.ci.playwright`), and its source repository and commit
(`org.opencontainers.image.source`, `.revision`). The `source` label links the package to this
repository on ghcr.io.

### 2. Where it is published, and when

`.github/workflows/ci-image.yml` builds the image for `linux/amd64`, the runner's platform, and
pushes it to `ghcr.io/raeinlee/rae.rs-ci`, tagged with the commit SHA it was built from. The job
summary prints the pushed digest.

- **ghcr.io**, because the repository is public: public packages are free there, pulls with a
  workflow's `GITHUB_TOKEN` don't count against usage, and the registry sits next to the
  runners. It needs no account or secret beyond GitHub's own.
- **Only on master.** It runs on a push to `master` that changes `.github/ci-image/**` or the
  workflow, or by hand (`workflow_dispatch`), and its job does nothing unless the ref is
  `master`. It has no `pull_request` trigger. A PR's code therefore never runs with
  `packages: write`, so no PR can publish or replace an image, even one from a fork or an agent.
  What gets built is only what the owner merged.
- **Least privilege.** `contents: read` and `packages: write`, for this workflow only. The
  gauntlet's permissions don't change. The only action it uses is `actions/checkout`, pinned by
  commit like the others. Login, build and push are plain `docker` commands.

### 3. CI pins a digest, not a tag (part B)

Part B moves the browser jobs into this image, referenced as
`ghcr.io/raeinlee/rae.rs-ci@sha256:…`, the digest this workflow prints.

- A tag can be pushed again. A digest names exactly one image, so a run on any commit uses the
  environment that commit names, and old runs can be repeated.
- So a new image changes nothing until a `gate-change` PR changes the pinned digest, and the
  gauntlet's verdict on that PR shows what the new image does.
- A Playwright upgrade in `package.json` needs a matching image: run this workflow by hand after
  the upgrade merges, then pin the new digest. Part B should make the gauntlet fail when the
  image's `rs.rae.ci.playwright` label differs from `package.json`, so the two can't drift apart
  unnoticed.

### 4. Baselines

The image fixes the environment from now on. It does not prove that the environment equals the
one G-VIS's baselines were made in: the mirror may have updated a font since then. **The baselines
may stay as they are only if part B shows it**, with G-VIS passing in the image against the
current baselines, unchanged, in every engine. If any differ, part B doesn't change them. Each
new baseline goes through a `snapshot-update` PR, with one reason per file (ADR-0007, §6.3). The
same applies to G-LH: part B's run shows whether its scores hold inside a container.

### 5. A CI-only dependency (P9)

The base image `ubuntu:26.04` (Canonical, pinned by digest above), the Ubuntu packages that
`playwright install-deps` selects, and the Node.js release used once during the build are CI-only
dependencies. None of them reaches visitors or the built site. G-DEPS checks only `package.json`,
so this ADR names them. A new base digest is a change to the Dockerfile, which is owner-controlled,
so it comes in a `gate-change` PR.

## Consequences

- After part B, a browser job pulls the image instead of downloading 176 MB from Ubuntu's mirror,
  so a slow mirror no longer slows the gauntlet. On a day when the mirror is fast, jobs take about
  the same time as before.
- The fonts and libraries the browsers draw with change only when the pinned digest changes.
- The owner makes the package public once, after the first build, and checks that it is linked to
  the repository. New packages start private, and a private package needs credentials and an
  access grant before a job can pull it.
- Part A alone changes no gate and no CI result.
- Updating Ubuntu's packages (for security fixes) means running the workflow and pinning the new
  digest. Because these images are used only by CI, never served, and run only the repository's own
  tests, the owner decides when to do that.
