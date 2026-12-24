#!/usr/bin/env bash
# Thin wrapper: isolate one harness worker with scripts/swarm-worktree.sh.
# Never merges and never deletes the worktree.

set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "ERROR: usage: run-in-worktree.sh <task> <worker> -- <command...>"
  exit 1
fi

task="$1"
worker="$2"
shift 2

if [[ "$1" != "--" ]]; then
  echo "ERROR: expected -- before command"
  exit 1
fi
shift

if [[ $# -lt 1 ]]; then
  echo "ERROR: command is required"
  exit 1
fi

script_dir="$(cd "$(dirname "$0")" && pwd)"
workflow_root="$(cd "${script_dir}/../.." && pwd)"
swarm="${workflow_root}/scripts/swarm-worktree.sh"

if [[ ! -f "$swarm" ]]; then
  echo "ERROR: missing ${swarm}"
  exit 1
fi

if ! repo_root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
  echo "ERROR: not a git repository"
  exit 1
fi

# swarm-worktree.sh resolves the main checkout from git-common-dir.
main_root="$(
  cd "$repo_root"
  git_common="$(git rev-parse --git-common-dir)"
  if [[ "$git_common" != /* ]]; then
    git_common="$(pwd)/$git_common"
  fi
  cd "$(dirname "$git_common")" && pwd
)"

worktree_path="${main_root}/.worktrees/${task}/${worker}"
branch="swarm/${task}/${worker}"

if git -C "$main_root" show-ref --verify --quiet "refs/heads/${branch}"; then
  echo "ERROR: branch already exists: ${branch}"
  exit 1
fi

if [[ -e "$worktree_path" ]]; then
  echo "ERROR: worktree path already exists: ${worktree_path}"
  exit 1
fi

(
  cd "$main_root"
  bash "$swarm" create "$task" "$worker" --base HEAD
)

set +e
(
  cd "$worktree_path"
  export TARGET_DIR="$worktree_path"
  "$@"
)
status=$?
set -e

echo "worktree: ${worktree_path}"
echo "branch: ${branch}"
echo "exit: ${status}"
exit "$status"
