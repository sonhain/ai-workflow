#!/usr/bin/env bash
# Portable git worktree helper for /swarm orchestration.
# Workers stay on isolated branches; only the coordinator merges.

set -euo pipefail

SLUG_RE='^[a-z0-9]+([._-][a-z0-9]+)*$'

usage() {
	cat <<'EOF'
Usage: scripts/swarm-worktree.sh <command> [args]

Commands:
  create <task> <worker1> [worker2 ...] [--base <ref>]
      Create isolated worktrees at .worktrees/<task>/<worker> on branches
      swarm/<task>/<worker>. Refuses unsafe slugs and existing paths/branches.

  status [task]
      Show active swarm worktrees, branch names, clean/dirty state, and
      commits ahead of the recorded base.

  merge <task> [--into <branch>]
      Merge each worker branch into the current branch, or into --into,
      one at a time. Stops on the first conflict. Never force-pushes or
      discards uncommitted work.

  cleanup <task> [--delete-branches] [--force]
      Remove worktrees with git worktree remove and git worktree prune.
      --delete-branches deletes merged swarm/<task>/* branches.
      Unmerged branches are kept unless --force is passed.

  -h, --help
      Show this help.

Examples:
  scripts/swarm-worktree.sh create auth-split api ui --base main
  scripts/swarm-worktree.sh status auth-split
  scripts/swarm-worktree.sh merge auth-split --into feature/auth-split
  scripts/swarm-worktree.sh cleanup auth-split --delete-branches
EOF
}

die() {
	echo "error: $*" >&2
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

main_root() {
	local git_common
	git_common="$(git rev-parse --git-common-dir)"
	if [[ "$git_common" != /* ]]; then
		git_common="$(pwd)/$git_common"
	fi
	( cd "$(dirname "$git_common")" && pwd )
}

require_repo() {
	git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
		|| die "not inside a git repository"
}

meta_path() {
	local root="$1"
	local task="$2"
	printf '%s/.worktrees/%s/.swarm-meta\n' "$root" "$task"
}

worktree_path() {
	local root="$1"
	local task="$2"
	local worker="$3"
	printf '%s/.worktrees/%s/%s\n' "$root" "$task" "$worker"
}

branch_name() {
	local task="$1"
	local worker="$2"
	printf 'swarm/%s/%s\n' "$task" "$worker"
}

read_meta_value() {
	local file="$1"
	local key="$2"
	[[ -f "$file" ]] || return 1
	local line
	while IFS= read -r line || [[ -n "$line" ]]; do
		if [[ "$line" == "$key="* ]]; then
			printf '%s\n' "${line#"$key="}"
			return 0
		fi
	done <"$file"
	return 1
}

list_task_workers() {
	local root="$1"
	local task="$2"
	local meta workers worker
	meta="$(meta_path "$root" "$task")"
	if workers="$(read_meta_value "$meta" "workers")"; then
		# shellcheck disable=SC2086
		for worker in $workers; do
			printf '%s\n' "$worker"
		done
		return 0
	fi
	if [[ -d "$root/.worktrees/$task" ]]; then
		local path
		for path in "$root/.worktrees/$task"/*; do
			[[ -d "$path" ]] || continue
			basename "$path"
		done
		return 0
	fi
	git -C "$root" for-each-ref --format='%(refname:short)' "refs/heads/swarm/$task/" \
		| while IFS= read -r ref; do
			printf '%s\n' "${ref##*/}"
		done
}

list_tasks() {
	local root="$1"
	local path
	if [[ -d "$root/.worktrees" ]]; then
		for path in "$root/.worktrees"/*; do
			[[ -d "$path" ]] || continue
			basename "$path"
		done
	fi
}

worktree_state() {
	local path="$1"
	if [[ ! -d "$path" ]]; then
		printf 'missing\n'
		return 0
	fi
	if [[ -n "$(git -C "$path" status --porcelain)" ]]; then
		printf 'dirty\n'
	else
		printf 'clean\n'
	fi
}

commits_ahead() {
	local root="$1"
	local base="$2"
	local branch="$3"
	if ! git -C "$root" rev-parse --verify "$branch" >/dev/null 2>&1; then
		printf 'n/a\n'
		return 0
	fi
	if ! git -C "$root" rev-parse --verify "$base" >/dev/null 2>&1; then
		printf 'n/a\n'
		return 0
	fi
	git -C "$root" rev-list --count "$base..$branch"
}

ensure_clean_tree() {
	local root="$1"
	local dirty
	dirty="$(git -C "$root" status --porcelain --untracked-files=all -- . ':!.worktrees' ':!.worktrees/**')"
	if [[ -n "$dirty" ]]; then
		die "working tree is dirty; commit or stash changes before continuing"
	fi
	if [[ -f "$root/.git/MERGE_HEAD" ]]; then
		die "a merge is already in progress; resolve it or run git merge --abort"
	fi
}

cmd_create() {
	local root task base worker path branch
	local -a workers=()
	task=""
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
				else
					workers+=("$1")
				fi
				shift
				;;
		esac
	done

	[[ -n "$task" ]] || die "create requires a task slug"
	[[ ${#workers[@]} -gt 0 ]] || die "create requires at least one worker slug"
	require_slug "task" "$task"
	for worker in "${workers[@]}"; do
		require_slug "worker" "$worker"
	done

	root="$(main_root)"
	git -C "$root" rev-parse --verify "$base" >/dev/null 2>&1 \
		|| die "base ref '$base' does not resolve"

	if [[ -e "$root/.worktrees/$task/.swarm-meta" ]]; then
		die "swarm task '$task' already exists"
	fi

	for worker in "${workers[@]}"; do
		path="$(worktree_path "$root" "$task" "$worker")"
		branch="$(branch_name "$task" "$worker")"
		if [[ -e "$path" ]]; then
			die "worktree path already exists: $path"
		fi
		if git -C "$root" show-ref --verify --quiet "refs/heads/$branch"; then
			die "branch already exists: $branch"
		fi
	done

	mkdir -p "$root/.worktrees/$task"
	{
		printf 'base_ref=%s\n' "$base"
		printf 'base_sha=%s\n' "$(git -C "$root" rev-parse "$base")"
		printf 'workers=%s\n' "${workers[*]}"
	} >"$(meta_path "$root" "$task")"

	for worker in "${workers[@]}"; do
		path="$(worktree_path "$root" "$task" "$worker")"
		branch="$(branch_name "$task" "$worker")"
		git -C "$root" worktree add -b "$branch" "$path" "$base" >/dev/null
		echo "created $path ($branch) from $base"
	done
}

print_status_for_task() {
	local root="$1"
	local task="$2"
	local meta base worker path branch state ahead
	meta="$(meta_path "$root" "$task")"
	base="$(read_meta_value "$meta" "base_sha" || true)"
	if [[ -z "$base" ]]; then
		base="HEAD"
	fi

	echo "task: $task"
	echo "base: $base"
	printf '%-16s %-28s %-8s %-8s %s\n' "WORKER" "BRANCH" "STATE" "AHEAD" "PATH"

	while IFS= read -r worker; do
		[[ -n "$worker" ]] || continue
		path="$(worktree_path "$root" "$task" "$worker")"
		branch="$(branch_name "$task" "$worker")"
		state="$(worktree_state "$path")"
		ahead="$(commits_ahead "$root" "$base" "$branch")"
		printf '%-16s %-28s %-8s %-8s %s\n' "$worker" "$branch" "$state" "$ahead ahead" "$path"
	done < <(list_task_workers "$root" "$task")
}

cmd_status() {
	local root task
	root="$(main_root)"
	if [[ $# -gt 1 ]]; then
		die "status accepts at most one task slug"
	fi
	if [[ $# -eq 1 ]]; then
		require_slug "task" "$1"
		print_status_for_task "$root" "$1"
		return 0
	fi

	local found=0
	while IFS= read -r task; do
		[[ -n "$task" ]] || continue
		found=1
		print_status_for_task "$root" "$task"
		echo
	done < <(list_tasks "$root")
	if [[ "$found" -eq 0 ]]; then
		echo "no active swarm worktrees"
	fi
}

cmd_merge() {
	local root task into worker branch path state
	task=""
	into=""

	while [[ $# -gt 0 ]]; do
		case "$1" in
			--into)
				[[ $# -ge 2 ]] || die "--into requires a branch"
				into="$2"
				shift 2
				;;
			-*)
				die "unknown merge option: $1"
				;;
			*)
				[[ -z "$task" ]] || die "merge accepts a single task slug"
				task="$1"
				shift
				;;
		esac
	done

	[[ -n "$task" ]] || die "merge requires a task slug"
	require_slug "task" "$task"
	root="$(main_root)"
	ensure_clean_tree "$root"

	if [[ -n "$into" ]]; then
		git -C "$root" rev-parse --verify "$into" >/dev/null 2>&1 \
			|| die "target branch '$into' does not resolve"
		git -C "$root" checkout "$into" >/dev/null
	fi

	local current
	current="$(git -C "$root" rev-parse --abbrev-ref HEAD)"

	while IFS= read -r worker; do
		[[ -n "$worker" ]] || continue
		branch="$(branch_name "$task" "$worker")"
		path="$(worktree_path "$root" "$task" "$worker")"
		git -C "$root" show-ref --verify --quiet "refs/heads/$branch" \
			|| die "missing worker branch: $branch"
		state="$(worktree_state "$path")"
		if [[ "$state" == "dirty" ]]; then
			die "worker worktree is dirty: $path (commit or discard worker changes first)"
		fi
		if git -C "$root" merge-base --is-ancestor "$branch" HEAD; then
			echo "already merged $branch into $current"
			continue
		fi
		echo "merging $branch into $current"
		if ! git -C "$root" merge --no-ff --no-edit "$branch"; then
			cat >&2 <<EOF
error: merge conflict while merging $branch into $current
Resolve the conflict, then continue:
  git add <resolved-files>
  git commit
  scripts/swarm-worktree.sh merge $task${into:+ --into $into}
Or abort this merge and keep the integration branch unchanged:
  git merge --abort
EOF
			exit 1
		fi
	done < <(list_task_workers "$root" "$task")

	echo "merged swarm/$task into $current"
}

branch_is_merged() {
	local root="$1"
	local branch="$2"
	local current
	current="$(git -C "$root" rev-parse --abbrev-ref HEAD)"
	git -C "$root" merge-base --is-ancestor "$branch" "$current"
}

cmd_cleanup() {
	local root task worker path branch state
	local delete_branches=0
	local force=0
	task=""

	while [[ $# -gt 0 ]]; do
		case "$1" in
			--delete-branches)
				delete_branches=1
				shift
				;;
			--force)
				force=1
				shift
				;;
			-*)
				die "unknown cleanup option: $1"
				;;
			*)
				[[ -z "$task" ]] || die "cleanup accepts a single task slug"
				task="$1"
				shift
				;;
		esac
	done

	[[ -n "$task" ]] || die "cleanup requires a task slug"
	require_slug "task" "$task"
	root="$(main_root)"

	local -a workers=()
	while IFS= read -r worker; do
		[[ -n "$worker" ]] || continue
		workers+=("$worker")
	done < <(list_task_workers "$root" "$task")

	if [[ "$delete_branches" -eq 1 && "$force" -eq 0 ]]; then
		for worker in "${workers[@]}"; do
			branch="$(branch_name "$task" "$worker")"
			if git -C "$root" show-ref --verify --quiet "refs/heads/$branch"; then
				if ! branch_is_merged "$root" "$branch"; then
					die "refusing to delete unmerged branch $branch (pass --force to override)"
				fi
			fi
		done
	fi

	for worker in "${workers[@]}"; do
		path="$(worktree_path "$root" "$task" "$worker")"
		state="$(worktree_state "$path")"
		if [[ "$state" == "dirty" && "$force" -eq 0 ]]; then
			die "worktree is dirty: $path (commit changes or pass --force)"
		fi
		if git -C "$root" worktree list --porcelain | grep -Fq "worktree $path"; then
			if [[ "$force" -eq 1 ]]; then
				git -C "$root" worktree remove --force "$path"
			else
				git -C "$root" worktree remove "$path"
			fi
			echo "removed worktree $path"
		elif [[ -d "$path" ]]; then
			if [[ "$force" -eq 1 ]]; then
				rm -rf "$path"
				echo "removed leftover path $path"
			else
				die "path exists but is not a registered worktree: $path"
			fi
		fi
	done

	git -C "$root" worktree prune

	if [[ "$delete_branches" -eq 1 ]]; then
		for worker in "${workers[@]}"; do
			branch="$(branch_name "$task" "$worker")"
			if git -C "$root" show-ref --verify --quiet "refs/heads/$branch"; then
				if [[ "$force" -eq 1 ]]; then
					git -C "$root" branch -D "$branch" >/dev/null
				else
					git -C "$root" branch -d "$branch" >/dev/null
				fi
				echo "deleted branch $branch"
			fi
		done
	fi

	rm -f "$(meta_path "$root" "$task")"
	if [[ -d "$root/.worktrees/$task" ]]; then
		rmdir "$root/.worktrees/$task" 2>/dev/null || true
	fi
	if [[ -d "$root/.worktrees" ]]; then
		rmdir "$root/.worktrees" 2>/dev/null || true
	fi
	echo "cleaned swarm task $task"
}

main() {
	if [[ $# -eq 0 ]]; then
		usage >&2
		exit 1
	fi

	case "$1" in
		-h|--help|help)
			usage
			exit 0
			;;
	esac

	require_repo
	local command="$1"
	shift

	case "$command" in
		create) cmd_create "$@" ;;
		status) cmd_status "$@" ;;
		merge) cmd_merge "$@" ;;
		cleanup) cmd_cleanup "$@" ;;
		*)
			usage >&2
			die "unknown command: $command"
			;;
	esac
}

main "$@"
