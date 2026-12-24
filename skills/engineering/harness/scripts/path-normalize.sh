# Shared path comparison. Source this file, then call same_path.
# Uses path-normalize.mjs so Git Bash /c/..., C:/..., and C:\... match.

_path_normalize_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

same_path() {
	node "${_path_normalize_dir}/path-normalize.mjs" --same "$1" "$2"
}

is_absolute_path() {
	local value="$1"
	[[ "$value" == /* || "$value" =~ ^[A-Za-z]:[\\/] ]]
}
