#!/usr/bin/env bash
# PreToolUse guard for Edit, Write and NotebookEdit. Owner-controlled (whitepaper §2.4, §6.7).
# Blocks edits to locked owner-controlled files (those already on master) before they happen. Exit 2 blocks the tool call,
# and stderr tells Claude why. Edits made through Bash are caught later by stop-gate.sh and CI.
set -uo pipefail

[ "${CLAUDE_HARNESS_UNLOCK:-0}" = "1" ] && exit 0

INPUT="$(cat)"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

FILE="$(printf '%s' "$INPUT" | json_field tool_input.file_path)"
[ -n "$FILE" ] || FILE="$(printf '%s' "$INPUT" | json_field tool_input.notebook_path)"
[ -n "$FILE" ] || exit 0

block() {
  echo "Blocked: $1" >&2
  exit 2
}

# Claude Code settings and hooks anywhere, including ~/.claude: an agent must never
# be able to switch its own constraints off.
case "$FILE" in
  */.claude/settings*.json | */.claude/hooks/*)
    block "$FILE configures the agent harness and is owner-controlled (whitepaper §6.7)."
    ;;
esac

CWD="$(printf '%s' "$INPUT" | json_field cwd)"
ROOT="$(git -C "${CWD:-${CLAUDE_PROJECT_DIR:-.}}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$ROOT" || exit 0
PHYS="$(pwd -P)"

case "$FILE" in
  "$ROOT"/*) REL="${FILE#"$ROOT"/}" ;;
  "$PHYS"/*) REL="${FILE#"$PHYS"/}" ;;
  *) exit 0 ;; # outside this repo
esac

if is_human_owned "$REL"; then
  block "$REL is human-owned content (whitepaper §2.3). Agents never write real content. Use mock content under src/content/_mock/ instead, or point out the problem to the owner."
fi

if is_locked "$REL"; then
  case "$REL" in
    features/*) block "$REL is an accepted feature file (it is on $(base_branch)). Behavior changes need a spec-change PR approved by the owner (whitepaper §2.4)." ;;
    *) block "$REL is owner-controlled and locked on $(base_branch) (whitepaper §2.4). Describe the change you need in the PR description instead." ;;
  esac
fi

case "$REL" in
  ledger/*)
    block "$REL is part of the ledger. Change it only through the pnpm chain:* scripts (whitepaper R-CRY-03, R-CRY-07)."
    ;;
esac

exit 0
