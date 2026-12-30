#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
runner="${script_dir}/run-in-worktree.sh"
temp_root="$(mktemp -d "${TMPDIR:-/tmp}/run-in-worktree.XXXXXX")"
repo_dir="${temp_root}/demo-repo"
task="review-f1"
worker="loop"
worktree_path="${repo_dir}/.worktrees/${task}/${worker}"
branch="swarm/${task}/${worker}"

cleanup() {
  if [[ -d "$repo_dir" ]]; then
    git -C "$repo_dir" worktree remove --force "$worktree_path" >/dev/null 2>&1 || true
  fi
  rm -rf "$temp_root"
}
trap cleanup EXIT

mkdir -p "$repo_dir"
git -C "$repo_dir" init -b main >/dev/null
git -C "$repo_dir" config user.name "Worktree Test"
git -C "$repo_dir" config user.email "worktree-test@example.com"
git -C "$repo_dir" config commit.gpgsign false
printf 'hello\n' > "${repo_dir}/README.md"
git -C "$repo_dir" add README.md
git -C "$repo_dir" commit -m "initial" >/dev/null

marker="${temp_root}/marker.txt"
set +e
output="$(
  cd "$repo_dir"
  bash "$runner" "$task" "$worker" -- bash -c "printf '%s\n' \"\$TARGET_DIR\" > '${marker}'; printf 'ran-in-worktree\n'"
)"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
  echo "ERROR: expected worktree command to exit 0, got ${status}"
  echo "$output"
  exit 1
fi

if [[ ! -d "$worktree_path" ]]; then
  echo "ERROR: worktree was deleted: ${worktree_path}"
  exit 1
fi

if ! bash -c "source '${script_dir}/path-normalize.sh'; same_path \"$(cat "$marker")\" '${worktree_path}'"; then
  echo "ERROR: TARGET_DIR was not the worktree path"
  echo "expected: ${worktree_path}"
  echo "got: $(cat "$marker")"
  exit 1
fi

if ! grep -q "worktree: ${worktree_path}" <<<"$output"; then
  echo "ERROR: runner did not print the worktree path"
  echo "$output"
  exit 1
fi

if ! grep -q "exit: 0" <<<"$output"; then
  echo "ERROR: runner did not print exit code 0"
  echo "$output"
  exit 1
fi

if ! git -C "$repo_dir" show-ref --verify --quiet "refs/heads/${branch}"; then
  echo "ERROR: branch ${branch} was not created"
  exit 1
fi

if [[ "$(git -C "$repo_dir" rev-parse --abbrev-ref HEAD)" != "main" ]]; then
  echo "ERROR: runner left the starting branch"
  exit 1
fi

set +e
exists_output="$(
  cd "$repo_dir"
  bash "$runner" "$task" "$worker" -- bash -c "true"
)"
exists_status=$?
set -e

if [[ "$exists_status" -eq 0 ]]; then
  echo "ERROR: expected failure when branch already exists"
  echo "$exists_output"
  exit 1
fi

if [[ ! -d "$worktree_path" ]]; then
  echo "ERROR: existing worktree was deleted after branch-exists failure"
  exit 1
fi

echo "OK: all worktree tests passed"
