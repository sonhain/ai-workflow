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

# Git Bash / stripped PATH (no-make tests) often hide Git\cmd and nodejs, so
# Windows node cannot spawn git.exe. Restore those directories when present.
ensure_windows_path() {
	local dir
	[[ -n "${WINDIR:-}${MSYSTEM:-}" ]] || return 0
	for dir in \
		"/c/Program Files/Git/cmd" \
		"/c/Program Files/Git/bin" \
		"/c/Program Files/Git/usr/bin" \
		"/c/Program Files/nodejs" \
		"/mnt/c/Program Files/Git/cmd" \
		"/mnt/c/Program Files/nodejs"; do
		if [[ -d "$dir" ]]; then
			case ":$PATH:" in
				*":$dir:"*) ;;
				*) PATH="${dir}:$PATH" ;;
			esac
		fi
	done
	export PATH
}

# Convert an MSYS/Git Bash path to a form Windows node can open.
# cygpath -m prints C:/Users/... . Fall back to /c/ -> C:/ when cygpath is absent.
to_native_path() {
	local value="$1"
	local cygpath_bin=""
	if command -v cygpath >/dev/null 2>&1; then
		cygpath_bin="$(command -v cygpath)"
	elif [[ -x "/c/Program Files/Git/usr/bin/cygpath" ]]; then
		cygpath_bin="/c/Program Files/Git/usr/bin/cygpath"
	elif [[ -x "/c/Program Files/Git/usr/bin/cygpath.exe" ]]; then
		cygpath_bin="/c/Program Files/Git/usr/bin/cygpath.exe"
	fi
	if [[ -n "$cygpath_bin" ]]; then
		"$cygpath_bin" -m "$value"
	elif [[ "$value" =~ ^/([A-Za-z])/(.*)$ ]]; then
		printf '%s:/%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
	elif [[ "$value" =~ ^/([A-Za-z])$ ]]; then
		printf '%s:/' "${BASH_REMATCH[1]}"
	else
		printf '%s' "$value"
	fi
}

ensure_windows_path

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
