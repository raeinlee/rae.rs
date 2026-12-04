#!/usr/bin/env bash
# Stop / SubagentStop gate. Owner-controlled (whitepaper §6.7).
#
# An agent may not finish its turn after changing a locked owner-controlled file (one that
# exists on master) on this branch, committed, staged or not. This also catches edits made
# through Bash, which the PreToolUse guard cannot see.
# Formatting, lint, typecheck and fast tests run in the git pre-commit hook (lefthook.yml), not here.
# Exit 0 lets Claude stop. Exit 2 keeps it working; stderr becomes its next instruction.
set -uo pipefail

INPUT="$(cat)"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

[ "${CLAUDE_HARNESS_UNLOCK:-0}" = "1" ] && exit 0

CWD="$(printf '%s' "$INPUT" | json_field cwd)"
ROOT="$(git -C "${CWD:-${CLAUDE_PROJECT_DIR:-.}}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$ROOT" || exit 0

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
exit 0
