#!/usr/bin/env bash
# Copy /harness runtime scripts into <project>/scripts/harness/.
# Idempotent: identical files are left in place. Refuses to overwrite a
# modified file unless --force is passed.

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
TARGET="${TARGET_DIR:-}"
FORCE=0

usage() {
	cat <<'EOF'
Usage: install-into-project.sh [--target DIR] [--force]

Copy the /harness runtime scripts into <project>/scripts/harness/ so a
team can commit them. Default project is TARGET_DIR, or the current git
toplevel, or the current directory.

  --target DIR   Project root to vendor into
  --force        Overwrite files that differ from the skill copy
  -h, --help     Show this help
EOF
}

while [[ $# -gt 0 ]]; do
	case "$1" in
		--target)
			[[ $# -ge 2 ]] || { echo "ERROR: --target requires a directory" >&2; exit 1; }
			TARGET="$2"
			shift 2
			;;
		--force)
			FORCE=1
			shift
			;;
		-h|--help)
			usage
			exit 0
			;;
		*)
			echo "ERROR: unknown option: $1" >&2
			usage >&2
			exit 1
			;;
	esac
done

if [[ -z "$TARGET" ]]; then
	if TARGET="$(git rev-parse --show-toplevel 2>/dev/null)"; then
		:
	else
		TARGET="$(pwd)"
	fi
fi

if [[ ! -d "$TARGET" ]]; then
	echo "ERROR: target directory does not exist: $TARGET" >&2
	exit 1
fi

TARGET="$(cd "$TARGET" && pwd)"
dest_dir="${TARGET}/scripts/harness"

runtime_files=(
	harness.sh
	ralph-loop.mjs
	evaluate-feature.mjs
	verify-contract.mjs
	json-file.mjs
	scheduler.mjs
	scheduler-status.mjs
	cleanup-worktrees.mjs
	harness-git-gate.mjs
	accept-features.mjs
	measure-log.mjs
	run-with-timeout.mjs
	harness-log.mjs
	harness-prompt.mjs
	setup-worktree.mjs
	ui-check.mjs
	run-in-worktree.sh
	worktree-helper.sh
	resolve-agent.sh
	path-normalize.mjs
	path-normalize.sh
	permission-denial.mjs
	write-agy-settings.mjs
)

mkdir -p "$dest_dir"

copied=0
unchanged=0
blocked=0

for name in "${runtime_files[@]}"; do
	src="${script_dir}/${name}"
	dest="${dest_dir}/${name}"
	if [[ ! -f "$src" ]]; then
		echo "ERROR: missing skill runtime file: $src" >&2
		exit 1
	fi
	if [[ -f "$dest" ]]; then
		if cmp -s "$src" "$dest"; then
			echo "unchanged ${dest}"
			unchanged=$((unchanged + 1))
			continue
		fi
		if [[ "$FORCE" -ne 1 ]]; then
			echo "ERROR: refusing to overwrite modified file: ${dest} (pass --force)" >&2
			blocked=$((blocked + 1))
			continue
		fi
		cp "$src" "$dest"
		chmod +x "$dest" 2>/dev/null || true
		echo "overwrote ${dest}"
		copied=$((copied + 1))
		continue
	fi
	cp "$src" "$dest"
	chmod +x "$dest" 2>/dev/null || true
	echo "copied ${dest}"
	copied=$((copied + 1))
done

if [[ "$blocked" -gt 0 ]]; then
	exit 1
fi

echo "Vendored harness scripts into ${dest_dir} (${copied} written, ${unchanged} unchanged)."
