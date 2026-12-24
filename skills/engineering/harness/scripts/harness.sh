#!/usr/bin/env bash
# Autonomous harness entrypoint. Never merges to main and never deletes the worktree.
# Locates sibling scripts from this file's path. Operates on TARGET_DIR or the
# current git toplevel.

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"

if [[ -n "${TARGET_DIR:-}" ]]; then
  if ! repo_root="$(cd "$TARGET_DIR" && git rev-parse --show-toplevel 2>/dev/null)"; then
    echo "ERROR: not a git repository"
    exit 1
  fi
else
  if ! repo_root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
    echo "ERROR: not a git repository"
    exit 1
  fi
fi

cd "$repo_root"

task="${1:-${TASK:-}}"
if [[ -z "$task" ]]; then
  echo "ERROR: TASK is required (pass as argument or env)"
  exit 1
fi

if [[ ! "$task" =~ ^[a-z0-9]+([._-][a-z0-9]+)*$ ]]; then
  echo "ERROR: TASK must be a lowercase slug (letters, digits, '.', '_' or '-')"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is not available"
  exit 1
fi

features="docs/specs/${task}.features.json"
state="docs/specs/${task}.state.md"

if [[ ! -f "$features" ]]; then
  echo "ERROR: missing ${features}"
  exit 1
fi

if [[ ! -f "$state" ]]; then
  echo "ERROR: missing ${state}"
  exit 1
fi

if [[ -n "$(git status --porcelain -- "$features" "$state")" ]]; then
  echo "ERROR: commit ${features} and ${state} before running the harness"
  exit 1
fi

if [[ -z "${AGENT_CMD:-}" ]]; then
  echo "ERROR: AGENT_CMD is required"
  exit 1
fi

if [[ -z "${EVAL_CMD:-}" ]]; then
  echo "ERROR: EVAL_CMD is required"
  exit 1
fi

if ! node "${script_dir}/verify-contract.mjs" "$features"; then
  echo "ERROR: features contract is invalid"
  exit 1
fi

timestamp="$(date -u +%Y%m%dt%H%M%Sz)"
swarm_task="h-${task}-${timestamp}"
worker="loop"
start_sha="$(git rev-parse HEAD)"

export TASK="$task"
export AGENT_CMD
export EVAL_CMD

set +e
bash "${script_dir}/run-in-worktree.sh" "$swarm_task" "$worker" -- \
  node "${script_dir}/ralph-loop.mjs"
status=$?
set -e

worktree_path="${repo_root}/.worktrees/${swarm_task}/${worker}"
branch="swarm/${swarm_task}/${worker}"

echo "task: ${task}"
echo "branch: ${branch}"
echo "worktree: ${worktree_path}"
echo "exit: ${status}"

if [[ -d "$worktree_path" ]]; then
  echo "commits:"
  git -C "$worktree_path" log --oneline "${start_sha}..HEAD"
fi

exit "$status"
