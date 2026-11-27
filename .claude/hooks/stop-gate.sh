#!/usr/bin/env bash
# Stop / SubagentStop gate. Owner-controlled (whitepaper §6.7).
#
# An agent may not finish its turn while the code is red. Before every stop:
#   1. No locked owner-controlled file (one that exists on master) may be changed on this branch.
#   2. `fix`       formats and applies safe lint fixes (writes files).
#   3. `lint`      checks lint and formatting, zero warnings (no writes).
#   4. `typecheck` checks types.
# Exit 0 lets Claude stop. Exit 2 keeps it working; stderr becomes its next instruction.
# A tree that already passed is remembered in .claude/.gate-pass, so plain replies cost nothing.
set -uo pipefail

INPUT="$(cat)"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

CWD="$(printf '%s' "$INPUT" | json_field cwd)"
ROOT="$(git -C "${CWD:-${CLAUDE_PROJECT_DIR:-.}}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$ROOT" || exit 0

# 1. Owner-controlled files.
if [ "${CLAUDE_HARNESS_UNLOCK:-0}" != "1" ]; then
  touched="$(changed_locked_paths)"
  if [ -n "$touched" ]; then
    {
      echo "Not done: these owner-controlled files are locked on $(base_branch) but were changed on this branch:"
      printf '%s\n' "$touched" | sed 's/^/  - /'
      echo "Revert them. If a gate or the spec should change, say so in the PR description"
      echo "and the owner will open a gate-change or spec-change PR (whitepaper §2.4)."
    } >&2
    exit 2
  fi
fi

# 2. Dormant until the project is scaffolded (M0, slice S0.1).
[ -f package.json ] || exit 0

# 3. Skip when this exact tree already passed. On first run with a clean tree,
#    trust what is already committed (CI vouches for it) and record a baseline.
CACHE=".claude/.gate-pass"
FP="$(tree_fingerprint)"
if [ -f "$CACHE" ]; then
  [ "$(cat "$CACHE")" = "$FP" ] && exit 0
elif tree_is_clean; then
  mkdir -p .claude && printf '%s\n' "$FP" > "$CACHE"
  exit 0
fi

PM="$(pm)"
step() {
  label="$1"
  script="$2"
  if ! has_script "$script"; then
    echo "Not done: package.json has no \"$script\" script. The stop gate requires \"fix\", \"lint\" and \"typecheck\" (whitepaper §6.7)." >&2
    exit 2
  fi
  if ! out="$("$PM" run -s "$script" 2>&1)"; then
    {
      echo "Not done: \`$PM run $script\` ($label) failed. Fix the cause, then finish."
      echo "Do not weaken rules, add suppressions without an ADR, or touch the hooks."
      echo
      printf '%s\n' "$out" | tail -n 120
    } >&2
    exit 2
  fi
}

step "format and safe fixes" fix
step "lint and format check" lint
step "type check" typecheck
# step "fast unit tests" test:fast   # owner: uncomment once M0 adds a fast test script

# `fix` may have rewritten files, so fingerprint again before remembering the pass.
mkdir -p .claude && tree_fingerprint > "$CACHE"
exit 0
