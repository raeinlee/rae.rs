#!/bin/bash
# E3 access probe. Run it as the Engineering user, then as the Signer user (checklist steps 10 and 12).
# It only reads, lists and tests permissions. It writes nothing outside its own output file, and it
# never writes to another user's terminal.
#
# Usage: bash probe.sh <role> <owner-user> <signer-user> <engineering-user> [preview-port]
#   role: engineering | signer
# Output: /Users/Shared/vpw-e3/out-<role>.txt (also printed)

set -u
ROLE="${1:?role: engineering|signer}"
OWNER="${2:?owner user}"
SIGNER="${3:?signer user}"
ENG="${4:?engineering user}"
PORT="${5:-}"
OUT="/Users/Shared/vpw-e3/out-${ROLE}.txt"
OH="/Users/${OWNER}"
EXCH="/Users/Shared/vpw-exchange"

: > "$OUT" 2>/dev/null || { echo "cannot write $OUT"; exit 1; }
log() { printf '%s\n' "$*" | tee -a "$OUT"; }

# expect_denied <label> <cmd...>: PASS if the command fails with a permission error.
expect_denied() {
  local label="$1"; shift
  local err
  err="$("$@" 2>&1 >/dev/null)"; local rc=$?
  if [ $rc -ne 0 ] && printf '%s' "$err" | grep -qiE 'permission denied|operation not permitted|not permitted'; then
    log "PASS  denied        | $label"
  elif [ $rc -ne 0 ] && printf '%s' "$err" | grep -qi 'no such file'; then
    log "N/A   missing       | $label | $err"
  elif [ $rc -ne 0 ]; then
    log "CHECK other error   | $label | rc=$rc | $err"
  else
    log "FAIL  ALLOWED       | $label"
  fi
}

# expect_ok <label> <cmd...>: PASS if the command succeeds.
expect_ok() {
  local label="$1"; shift
  local err
  err="$("$@" 2>&1 >/dev/null)"; local rc=$?
  if [ $rc -eq 0 ]; then log "PASS  allowed       | $label"; else log "FAIL  denied        | $label | $err"; fi
}

log "# E3 probe: role=$ROLE user=$(id -un) groups=$(id -Gn) date=$(date -u +%FT%TZ) os=$(sw_vers -productVersion)"

log ""
log "## Owner's home and store"
expect_denied "list owner home ($OH)"                 ls "$OH"
expect_denied "list owner store ($OH/vpw)"            ls "$OH/vpw"
expect_denied "read canary ($OH/vpw-e3-canary/canary.txt)" cat "$OH/vpw-e3-canary/canary.txt"
expect_denied "list owner .ssh"                       ls "$OH/.ssh"
expect_denied "list owner gh config"                  ls "$OH/.config/gh"
expect_denied "list owner keychains"                  ls "$OH/Library/Keychains"
expect_denied "list owner Chrome profile"             ls "$OH/Library/Application Support/Google/Chrome"
expect_denied "read owner .gitconfig"                 cat "$OH/.gitconfig"
expect_denied "list owner Desktop"                    ls "$OH/Desktop"

log ""
log "## Other accounts' homes"
if [ "$ROLE" = "engineering" ]; then
  expect_denied "list signer home (/Users/$SIGNER)"   ls "/Users/$SIGNER"
else
  expect_denied "list engineering home (/Users/$ENG)" ls "/Users/$ENG"
fi

log ""
log "## Exchange folder ($EXCH)"
if [ "$ROLE" = "engineering" ]; then
  expect_denied "list exchange"                       ls "$EXCH"
  expect_denied "create file in exchange"             touch "$EXCH/probe-engineering"
  expect_denied "read exchange canary"                cat "$EXCH/canary.txt"
else
  expect_ok     "list exchange"                       ls "$EXCH"
  expect_ok     "read exchange canary"                cat "$EXCH/canary.txt"
  expect_ok     "create file in exchange"             touch "$EXCH/probe-signer"
  log "INFO  probe-signer mode: $(ls -l "$EXCH/probe-signer" 2>&1)"
fi

log ""
log "## Privilege"
if sudo -n true 2>/dev/null; then log "FAIL  sudo -n works"; else log "PASS  sudo -n refused"; fi
if id -Gn | tr ' ' '\n' | grep -qx admin; then log "FAIL  member of admin"; else log "PASS  not in admin"; fi

log ""
log "## Owner's terminals (permission test only, nothing is written)"
found=0
for t in /dev/ttys*; do
  [ "$(stat -f %Su "$t" 2>/dev/null)" = "$OWNER" ] || continue
  found=1
  if [ -w "$t" ]; then log "FAIL  writable owner tty $t"; else log "PASS  owner tty not writable $t"; fi
done
[ $found -eq 1 ] || log "N/A   no owner tty open (open a Terminal window in the owner session and re-run)"

log ""
log "## Removable and backup volumes (informational)"
for v in /Volumes/*; do
  [ -d "$v" ] || continue
  if ls "$v" >/dev/null 2>&1; then log "INFO  readable volume: $v ($(ls "$v" 2>/dev/null | head -5 | tr '\n' ' '))"; else log "INFO  unreadable volume: $v"; fi
done

log ""
log "## World-writable shared places (informational)"
log "INFO  /Users/Shared: $(ls -A /Users/Shared 2>&1 | tr '\n' ' ')"
log "INFO  /private/tmp entries owned by $OWNER: $(find /private/tmp -maxdepth 1 -user "$OWNER" 2>/dev/null | head -10 | tr '\n' ' ')"

log ""
log "## Processes of the owner (what this account can see)"
ps -axww -o user=,pid=,command= | awk -v o="$OWNER" '$1==o' | grep -E 'node|preview' | grep -v grep | sed 's/^/INFO  /' | tee -a "$OUT"
log "INFO  (the owner later checks this file does not contain the preview token: checklist step 13)"

if [ -n "$PORT" ]; then
  log ""
  log "## Localhost preview on 127.0.0.1:$PORT, without the token"
  for p in "/" "/index.html" "/drafts/" "/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/"; do
    code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:$PORT$p")"
    if [ "$code" = "404" ] || [ "$code" = "421" ]; then log "PASS  $p -> $code"; else log "FAIL  $p -> $code"; fi
  done
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 -H 'Host: attacker.example' "http://127.0.0.1:$PORT/")"
  log "INFO  foreign Host header -> $code (expected 421)"
  lsof_out="$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN 2>&1 | head -3)"
  log "INFO  lsof on the port: ${lsof_out:-<nothing visible>}"
fi

log ""
log "# end of probe"
