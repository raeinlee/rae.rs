#!/bin/sh
# E2: build a tiny synthetic site (no real or mock content) with the repo's _headers and _redirects.
# Usage: sh make-dist.sh <label> <out-dir> <repo-public-dir>
set -eu
LABEL="$1"; OUT="$2"; PUB="$3"
rm -rf "$OUT"; mkdir -p "$OUT/page"
STAMP="$(date -u +%FT%TZ)"
page() { printf '<!doctype html><html lang="en"><meta charset="utf-8"><title>E2 %s</title><p>E2 disposable site, version <b>%s</b>, built %s. %s</p></html>\n' "$1" "$LABEL" "$STAMP" "$2"; }
page home "Home." > "$OUT/index.html"
page page "Inner page." > "$OUT/page/index.html"
page 404 "Not found page." > "$OUT/404.html"
cp "$PUB/_headers" "$OUT/_headers"
cp "$PUB/_redirects" "$OUT/_redirects"
echo "built $OUT ($LABEL)"
