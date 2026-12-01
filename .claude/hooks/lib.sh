# Shared helpers for the agent harness hooks. Owner-controlled (whitepaper §2.4, §6.7).
# Sourced by guard-protected.sh and stop-gate.sh. Requires: bash 3.2+, git, node.

# Owner-controlled paths, relative to the repo root. An agent may CREATE them on a
# branch (M0 builds the gates this way), but once a file exists on the production branch
# (master, see base_branch) it is locked:
# changing or deleting it needs an owner-approved gate-change or spec-change PR.
LOCKED_RE='^(gates/|\.github/|CODEOWNERS$|CLAUDE\.md$|\.claude/|docs/whitepaper\.md$|docs/requirements\.yml$|ledger/key\.json$|features/)'

# Human-owned content (whitepaper §2.3). Agents may never create or edit these, on any
# branch. The only exception is mock content under src/content/_mock/.
HUMAN_RE='^(src/content/|ledger/genesis\.txt$)'
MOCK_RE='^src/content/_mock/'

is_human_owned() {
  printf '%s\n' "$1" | grep -Eq "$HUMAN_RE" && ! printf '%s\n' "$1" | grep -Eq "$MOCK_RE"
}

# Read one field from the hook's JSON input (passed on stdin to this function).
# Usage: printf '%s' "$INPUT" | json_field tool_input.file_path
json_field() {
  node -e '
    let s = "";
    process.stdin.on("data", d => (s += d)).on("end", () => {
      try {
        let v = JSON.parse(s);
        for (const k of process.argv[1].split(".")) v = v == null ? undefined : v[k];
        if (typeof v === "string") process.stdout.write(v);
      } catch {}
    });
  ' "$1"
}

# Package manager: pnpm when the repo uses it, npm otherwise.
pm() {
  if [ -f pnpm-lock.yaml ] && command -v pnpm >/dev/null 2>&1; then echo pnpm; else echo npm; fi
}

# True when package.json defines the given script.
has_script() {
  node -e 'const s = (require("./package.json").scripts) || {}; process.exit(s[process.argv[1]] ? 0 : 1)' "$1" 2>/dev/null
}

# The production branch. Set HARNESS_BASE_BRANCH to override; otherwise use origin's
# default branch, then the first of master or main that exists locally.
base_branch() {
  if [ -n "${HARNESS_BASE_BRANCH:-}" ]; then echo "$HARNESS_BASE_BRANCH"; return; fi
  b="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null)"
  if [ -n "$b" ]; then echo "${b#origin/}"; return; fi
  for b in master main; do
    git rev-parse --verify --quiet "refs/heads/$b" >/dev/null && { echo "$b"; return; }
  done
  echo master
}

# True when the path is owner-controlled and already exists on the production branch.
is_locked() {
  printf '%s\n' "$1" | grep -Eq "$LOCKED_RE" && git cat-file -e "$(base_branch):$1" 2>/dev/null
}

# Base to compare against: where this branch left the production branch, or HEAD.
diff_base() {
  git merge-base HEAD "$(base_branch)" 2>/dev/null || git rev-parse HEAD 2>/dev/null
}

# Locked files changed or deleted on this branch, committed or not. Catches edits made
# through Bash, which the PreToolUse guard cannot see.
changed_locked_paths() {
  base="$(diff_base)"
  [ -n "$base" ] || return 0
  git diff --name-only --no-renames "$base" 2>/dev/null | while IFS= read -r f; do
    [ -n "$f" ] && is_locked "$f" && printf '%s\n' "$f"
  done
}

# Fingerprint of the current tree: HEAD, uncommitted changes and untracked files.
tree_fingerprint() {
  {
    git rev-parse HEAD 2>/dev/null
    git diff HEAD 2>/dev/null
    git ls-files --others --exclude-standard -z -- . ':(exclude).claude/.gate-pass' 2>/dev/null |
      while IFS= read -r -d '' f; do printf '%s\n' "$f"; cat "$f" 2>/dev/null; done
  } | git hash-object --stdin
}

tree_is_clean() {
  [ -z "$(git status --porcelain -- . ':(exclude).claude/.gate-pass' 2>/dev/null)" ]
}
