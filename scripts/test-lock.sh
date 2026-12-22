#!/usr/bin/env bash
# OS-level read-only lock for existing test files.
# Unix: chmod -R a-w. Windows: use scripts/test-lock.ps1 or attrib +R.

set -euo pipefail

usage() {
	cat <<'EOF'
Usage: scripts/test-lock.sh <lock|unlock|status> [dir]

Make existing test files read-only at the OS level so agents cannot edit
them to force a failing test green.

Commands:
  lock [dir]     Remove write permission from every file and directory
                 under dir (chmod -R a-w).
  unlock [dir]   Restore owner write permission (chmod -R u+rwX).
  status [dir]   Report whether dir is locked, unlocked, or mixed.

If dir is omitted, the default is ./tests when that directory exists.

Windows (PowerShell):
  powershell -File scripts/test-lock.ps1 lock tests
  attrib +R /S /D tests\*

Unlock before writing a brand-new test file if the directory itself is
locked. TDD can still add tests after unlock, or lock files only after
the new test exists.
EOF
}

die() {
	echo "error: $*" >&2
	exit 1
}

default_dir() {
	if [[ -d tests ]]; then
		printf 'tests\n'
		return 0
	fi
	die "no directory given and ./tests does not exist"
}

resolve_dir() {
	local dir="${1:-}"
	if [[ -z "$dir" ]]; then
		dir="$(default_dir)"
	fi
	[[ -d "$dir" ]] || die "directory not found: $dir"
	printf '%s\n' "$dir"
}

is_writable() {
	[[ -w "$1" ]]
}

cmd="${1:-}"
case "$cmd" in
	-h|--help|"")
		usage
		[[ -n "$cmd" ]] && exit 0
		exit 1
		;;
	lock|unlock|status)
		shift
		;;
	*)
		die "unknown command: $cmd"
		;;
esac

DIR="$(resolve_dir "${1:-}")"

case "$cmd" in
	lock)
		chmod -R a-w "$DIR"
		echo "locked: $DIR (chmod -R a-w)"
		echo "Windows equivalent: attrib +R /S /D ${DIR}\\*"
		;;
	unlock)
		chmod -R u+rwX "$DIR"
		echo "unlocked: $DIR (chmod -R u+rwX)"
		echo "Windows equivalent: attrib -R /S /D ${DIR}\\*"
		;;
	status)
		locked=0
		unlocked=0
		while IFS= read -r -d '' path; do
			if is_writable "$path"; then
				unlocked=$((unlocked + 1))
			else
				locked=$((locked + 1))
			fi
		done < <(find "$DIR" -print0)
		if [[ "$locked" -gt 0 && "$unlocked" -eq 0 ]]; then
			echo "status: locked ($DIR)"
		elif [[ "$unlocked" -gt 0 && "$locked" -eq 0 ]]; then
			echo "status: unlocked ($DIR)"
		else
			echo "status: mixed ($DIR; locked=$locked unlocked=$unlocked)"
		fi
		;;
esac
