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
