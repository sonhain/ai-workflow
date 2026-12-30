#!/usr/bin/env bash
# Minimal single-worker git worktree helper for /harness.
# Creates .worktrees/<task>/<worker> on branch swarm/<task>/<worker>.
# Never merges and never deletes the worktree.

set -euo pipefail

SLUG_RE='^[a-z0-9]+([._-][a-z0-9]+)*$'

usage() {
	cat <<'EOF'
Usage: worktree-helper.sh create <task> <worker> [--base <ref>]

Create one isolated worktree at .worktrees/<task>/<worker> on branch
swarm/<task>/<worker>. Refuses unsafe slugs and existing paths/branches.
EOF
}

die() {
	echo "ERROR: $*" >&2
	exit 1
}

is_slug() {
	[[ "$1" =~ $SLUG_RE ]]
}

require_slug() {
	local kind="$1"
	local value="$2"
	if ! is_slug "$value"; then
		die "unsafe $kind slug '$value' (use lowercase letters, digits, '.', '_' or '-')"
	fi
}

# shellcheck source=path-normalize.sh
source "$(cd "$(dirname "$0")" && pwd)/path-normalize.sh"

main_root() {
	local git_common
	git_common="$(git rev-parse --git-common-dir)"
	if ! is_absolute_path "$git_common"; then
		git_common="$(pwd)/$git_common"
	fi
	prefer_logical_path "$(cd "$(dirname "$git_common")" && pwd)"
}

if [[ $# -eq 0 || "$1" == "-h" || "$1" == "--help" || "$1" == "help" ]]; then
	usage
	if [[ $# -eq 0 ]]; then
		exit 1
	fi
	exit 0
fi

if [[ "$1" != "create" ]]; then
	usage >&2
	die "unknown command: $1"
fi
shift

task=""
worker=""
base="HEAD"

while [[ $# -gt 0 ]]; do
	case "$1" in
		--base)
			[[ $# -ge 2 ]] || die "--base requires a ref"
			base="$2"
			shift 2
			;;
		-*)
			die "unknown create option: $1"
			;;
		*)
			if [[ -z "$task" ]]; then
				task="$1"
			elif [[ -z "$worker" ]]; then
				worker="$1"
			else
				die "create accepts a single worker slug"
			fi
			shift
			;;
	esac
done

[[ -n "$task" ]] || die "create requires a task slug"
[[ -n "$worker" ]] || die "create requires a worker slug"
require_slug "task" "$task"
require_slug "worker" "$worker"

git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
	|| die "not inside a git repository"

root="$(main_root)"
git -C "$root" rev-parse --verify "$base" >/dev/null 2>&1 \
	|| die "base ref '$base' does not resolve"

path="${root}/.worktrees/${task}/${worker}"
branch="swarm/${task}/${worker}"

if [[ -e "$path" ]]; then
	die "worktree path already exists: $path"
fi
if git -C "$root" show-ref --verify --quiet "refs/heads/${branch}"; then
	die "branch already exists: ${branch}"
fi

mkdir -p "${root}/.worktrees/${task}"
git -C "$root" worktree add -b "$branch" "$path" "$base" >/dev/null
echo "created $path ($branch) from $base"
