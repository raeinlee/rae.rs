# The CI image for the browser gates (ADR-0086). Owner-controlled.
#
# Ubuntu 26.04, the runner's version, pinned by digest, with git and the system libraries and
# fonts that Playwright's three engines need. The browsers themselves are not here: CI keeps them
# in its .cache/tools cache. ci-image.yml builds this and passes both versions from package.json:
#
#   docker build --build-arg NODE_VERSION=<devEngines.runtime.version> \
#     --build-arg PLAYWRIGHT_VERSION=<@playwright/test> .github/ci-image
#
# Node is downloaded only to run `playwright install-deps`, checked against nodejs.org's
# checksums, and deleted afterwards with the packages only it needed. CI sets Node up itself
# (actions/setup-node).
#
# The runner image also has DejaVu and Lato. They are the system's default fallback fonts there
# (sans-serif, serif, monospace, Hebrew, Arabic, math), so G-VIS's baselines and G-BDD's font
# checks were made with them. Without them every fallback is WenQuanYi Zen Hei, which changed 37
# screenshots and moved the header in Firefox (ADR-0086 §4). So the image installs them too.
#
# RS_RAE_CI_PLAYWRIGHT marks the image for the gates: gates/scripts/playwright-gate.ts installs no
# system libraries when it is set, and fails when it differs from the Playwright in package.json.

FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd

ARG NODE_VERSION
ARG PLAYWRIGHT_VERSION
ARG TARGETARCH

ENV DEBIAN_FRONTEND=noninteractive

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN test -n "$NODE_VERSION" && test -n "$PLAYWRIGHT_VERSION" \
 && case "$TARGETARCH" in amd64) arch=x64 ;; arm64) arch=arm64 ;; *) exit 1 ;; esac \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git curl xz-utils libatomic1 \
 && node="node-v${NODE_VERSION}-linux-${arch}" \
 && cd /tmp \
 && curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/${node}.tar.xz" \
 && curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" \
 && grep " ${node}.tar.xz\$" SHASUMS256.txt | sha256sum -c - \
 && tar -xJf "${node}.tar.xz" \
 && PATH="/tmp/${node}/bin:$PATH" npm exec --yes --package="@playwright/test@${PLAYWRIGHT_VERSION}" \
      -- playwright install-deps chromium firefox webkit \
 && apt-get install -y --no-install-recommends \
      fonts-dejavu-core fonts-dejavu-extra fonts-dejavu-mono fonts-lato \
 && rm -rf /tmp/* /root/.npm \
 && apt-mark auto curl xz-utils libatomic1 \
 && apt-get autoremove -y --purge \
 && rm -rf /var/lib/apt/lists/*

ENV RS_RAE_CI_PLAYWRIGHT=${PLAYWRIGHT_VERSION}
