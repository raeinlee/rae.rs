#!/bin/sh
# Build command for the disposable Git-connected Worker (Cloudflare Workers Builds runs `sh build.sh`).
set -eu
LABEL="git:${WORKERS_CI_BRANCH:-local}@$(printf '%.8s' "${WORKERS_CI_COMMIT_SHA:-unknown}")"
sh ./make-dist.sh "$LABEL" ./dist ./public
