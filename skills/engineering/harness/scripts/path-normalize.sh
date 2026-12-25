# Shared path comparison. Source this file, then call same_path.
# Uses path-normalize.mjs so Git Bash /c/..., C:/..., and C:\... match.

_path_normalize_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

same_path() {
	node "$(to_native_path "${_path_normalize_dir}/path-normalize.mjs")" --same "$1" "$2"
}

is_absolute_path() {
	local value="$1"
	[[ "$value" == /* || "$value" =~ ^[A-Za-z]:[\\/] ]]
}

# Convert an MSYS/Git Bash path to a form Windows node can open.
# cygpath -m prints C:/Users/... . Leave the path unchanged when cygpath is absent.
to_native_path() {
	local value="$1"
	if command -v cygpath >/dev/null 2>&1; then
		cygpath -m "$value"
	else
		printf '%s' "$value"
	fi
}

# Git Bash maps /tmp to C:/Users/.../Temp. `cd && pwd` canonicalizes, while
# callers that built paths from mktemp /tmp keep the logical form. Prefer the
# caller's path when it names the same directory so printed worktree paths match.
prefer_logical_path() {
	local canonical="$1"
	local candidate
	for candidate in "${TARGET_DIR:-}" "${PWD:-}" "$(pwd)"; do
		if [[ -n "$candidate" ]] && same_path "$candidate" "$canonical"; then
			printf '%s' "$candidate"
			return 0
		fi
	done
	printf '%s' "$canonical"
}
