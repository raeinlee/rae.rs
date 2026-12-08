#!/bin/sh
# E2: status and security headers of a deployed site, for plain requests and browser navigations.
# Usage: sh check.sh <base-url>     e.g. sh check.sh https://vpw-e2-direct.<subdomain>.workers.dev
set -u
BASE="${1%/}"
HDRS="content-security-policy strict-transport-security x-content-type-options referrer-policy permissions-policy"
probe() { # <label> <path> [curl args...]
  label="$1"; path="$2"; shift 2
  out="$(curl -sS -D - -o /dev/null -m 15 "$@" "$BASE$path" 2>&1)"
  status="$(printf '%s' "$out" | head -1 | tr -d '\r')"
  missing=""
  for h in $HDRS; do printf '%s' "$out" | grep -qi "^$h:" || missing="$missing $h"; done
  loc="$(printf '%s' "$out" | grep -i '^location:' | tr -d '\r')"
  printf '%-28s %-22s %-14s missing:[%s] %s\n' "$label" "$path" "$status" "${missing# }" "$loc"
}
NAV="-H Sec-Fetch-Mode:navigate -H Sec-Fetch-Dest:document -H Accept:text/html"
echo "# $BASE  $(date -u +%FT%TZ)"
for p in / /page/ /no-such-page/ /404 /404.html; do
  probe "plain" "$p"
  # shellcheck disable=SC2086
  probe "navigation" "$p" $NAV
done
