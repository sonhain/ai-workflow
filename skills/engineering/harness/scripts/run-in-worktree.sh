#!/usr/bin/env bash
# Isolate one harness worker with the bundled worktree helper.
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
helper="${script_dir}/worktree-helper.sh"
# shellcheck source=path-normalize.sh
source "${script_dir}/path-normalize.sh"

if [[ ! -f "$helper" ]]; then
  echo "ERROR: missing ${helper}"
  exit 1
fi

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

# The helper resolves the main checkout from git-common-dir.
main_root="$(
  cd "$repo_root"
  git_common="$(git rev-parse --git-common-dir)"
  if ! is_absolute_path "$git_common"; then
    git_common="$(pwd)/$git_common"
  fi
  cd "$(dirname "$git_common")" && pwd
)"
main_root="$(prefer_logical_path "$main_root")"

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
  bash "$helper" create "$task" "$worker" --base HEAD
)

set +e
(
  cd "$worktree_path"
  export TARGET_DIR="$worktree_path"
  if [[ -f "${script_dir}/setup-worktree.mjs" ]]; then
    node "$(to_native_path "${script_dir}/setup-worktree.mjs")"
  fi
  "$@"
)
status=$?
set -e

echo "worktree: ${worktree_path}"
echo "branch: ${branch}"
echo "exit: ${status}"
exit "$status"
