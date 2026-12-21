#!/usr/bin/env bash
# Integration tests for scripts/swarm-worktree.sh against a temporary git repo.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
HELPER="$REPO/scripts/swarm-worktree.sh"
TMP="$(mktemp -d)"
cleanup() {
	rm -rf "$TMP"
}
trap cleanup EXIT

fail() {
	echo "FAIL: $*" >&2
	exit 1
}

pass() {
	echo "ok: $*"
}

assert_file() {
	[[ -f "$1" ]] || fail "expected file $1"
}

assert_dir() {
	[[ -d "$1" ]] || fail "expected directory $1"
}

assert_no_path() {
	[[ ! -e "$1" ]] || fail "expected $1 to be absent"
}

assert_contains() {
	local haystack="$1"
	local needle="$2"
	printf '%s\n' "$haystack" | grep -Fq -- "$needle" || fail "expected output to contain: $needle"
}

assert_eq() {
	[[ "$1" == "$2" ]] || fail "expected '$2', got '$1'"
}

git_init_repo() {
	local dir="$1"
	mkdir -p "$dir"
	git -C "$dir" init -b main >/dev/null
	git -C "$dir" config user.name "Swarm Test"
	git -C "$dir" config user.email "swarm-test@example.com"
	git -C "$dir" config commit.gpgsign false
	printf 'base\n' >"$dir/README.md"
	printf 'shared\n' >"$dir/shared.txt"
	printf '.worktrees/\n' >"$dir/.gitignore"
	git -C "$dir" add README.md shared.txt .gitignore
	git -C "$dir" commit -m "initial" >/dev/null
}

run_helper() {
	( cd "$WORKDIR" && bash "$HELPER" "$@" )
}

[[ -x "$HELPER" ]] || fail "helper is missing or not executable: $HELPER"

help_out="$(bash "$HELPER" --help)"
assert_contains "$help_out" "create <task> <worker1>"
assert_contains "$help_out" "status [task]"
assert_contains "$help_out" "merge <task>"
assert_contains "$help_out" "cleanup <task>"
pass "--help prints usage"

WORKDIR="$TMP/repo"
git_init_repo "$WORKDIR"

if run_helper create "Bad Task" worker-a >/dev/null 2>"$TMP/err"; then
	fail "create should reject unsafe task slug"
fi
assert_contains "$(cat "$TMP/err")" "slug"
pass "create rejects unsafe slugs"

if run_helper create demo >/dev/null 2>"$TMP/err"; then
	fail "create should require at least one worker"
fi
pass "create requires workers"

run_helper create demo api ui --base main >/dev/null
assert_dir "$WORKDIR/.worktrees/demo/api"
assert_dir "$WORKDIR/.worktrees/demo/ui"
assert_eq "$(git -C "$WORKDIR/.worktrees/demo/api" rev-parse --abbrev-ref HEAD)" "swarm/demo/api"
assert_eq "$(git -C "$WORKDIR/.worktrees/demo/ui" rev-parse --abbrev-ref HEAD)" "swarm/demo/ui"
pass "create makes isolated worktrees and branches"

if run_helper create demo api >/dev/null 2>"$TMP/err"; then
	fail "create should refuse to overwrite an existing worktree or branch"
fi
assert_contains "$(cat "$TMP/err")" "already exists"
pass "create refuses overwrite"

printf 'from-api\n' >"$WORKDIR/.worktrees/demo/api/api.txt"
git -C "$WORKDIR/.worktrees/demo/api" add api.txt
git -C "$WORKDIR/.worktrees/demo/api" commit -m "api worker" >/dev/null

printf 'dirty\n' >"$WORKDIR/.worktrees/demo/ui/ui.txt"
status_out="$(run_helper status demo)"
assert_contains "$status_out" "swarm/demo/api"
assert_contains "$status_out" "swarm/demo/ui"
assert_contains "$status_out" "clean"
assert_contains "$status_out" "dirty"
assert_contains "$status_out" "ahead"
pass "status reports branches, dirty state, and commits ahead"

git -C "$WORKDIR/.worktrees/demo/ui" add ui.txt
git -C "$WORKDIR/.worktrees/demo/ui" commit -m "ui worker" >/dev/null

run_helper merge demo --into main >/dev/null
assert_file "$WORKDIR/api.txt"
assert_file "$WORKDIR/ui.txt"
assert_eq "$(cat "$WORKDIR/api.txt")" "from-api"
assert_eq "$(cat "$WORKDIR/ui.txt")" "dirty"
pass "merge integrates worker branches into the target branch"

run_helper cleanup demo --delete-branches >/dev/null
assert_no_path "$WORKDIR/.worktrees/demo/api"
assert_no_path "$WORKDIR/.worktrees/demo/ui"
if git -C "$WORKDIR" show-ref --verify --quiet refs/heads/swarm/demo/api; then
	fail "cleanup --delete-branches should delete merged branches"
fi
if git -C "$WORKDIR" show-ref --verify --quiet refs/heads/swarm/demo/ui; then
	fail "cleanup --delete-branches should delete merged branches"
fi
pass "cleanup removes worktrees and merged branches"

# Conflict handling and unmerged-branch refusal.
WORKDIR="$TMP/conflict"
git_init_repo "$WORKDIR"
run_helper create race left right --base main >/dev/null

printf 'left\n' >"$WORKDIR/.worktrees/race/left/shared.txt"
git -C "$WORKDIR/.worktrees/race/left" add shared.txt
git -C "$WORKDIR/.worktrees/race/left" commit -m "left change" >/dev/null

printf 'right\n' >"$WORKDIR/.worktrees/race/right/shared.txt"
git -C "$WORKDIR/.worktrees/race/right" add shared.txt
git -C "$WORKDIR/.worktrees/race/right" commit -m "right change" >/dev/null

if run_helper merge race --into main >"$TMP/merge.out" 2>"$TMP/merge.err"; then
	fail "merge should stop on conflict"
fi
merge_text="$(cat "$TMP/merge.out" "$TMP/merge.err")"
assert_contains "$merge_text" "conflict"
assert_contains "$merge_text" "git merge --abort"
if [[ -f "$WORKDIR/.git/MERGE_HEAD" ]]; then
	git -C "$WORKDIR" merge --abort
fi
assert_eq "$(git -C "$WORKDIR" status --porcelain)" ""
pass "merge stops on conflict with recovery instructions"

if run_helper cleanup race --delete-branches >"$TMP/clean.out" 2>"$TMP/clean.err"; then
	fail "cleanup --delete-branches should refuse unmerged branches without --force"
fi
clean_text="$(cat "$TMP/clean.out" "$TMP/clean.err")"
assert_contains "$clean_text" "unmerged"
git -C "$WORKDIR" show-ref --verify --quiet refs/heads/swarm/race/left \
	|| fail "unmerged branch swarm/race/left should still exist"
git -C "$WORKDIR" show-ref --verify --quiet refs/heads/swarm/race/right \
	|| fail "unmerged branch swarm/race/right should still exist"
pass "cleanup refuses unmerged branches without --force"

run_helper cleanup race --delete-branches --force >/dev/null
assert_no_path "$WORKDIR/.worktrees/race/left"
assert_no_path "$WORKDIR/.worktrees/race/right"
if git -C "$WORKDIR" show-ref --verify --quiet refs/heads/swarm/race/left; then
	fail "--force should delete unmerged branch swarm/race/left"
fi
pass "cleanup --force deletes unmerged branches"

echo "Swarm worktree tests passed."
