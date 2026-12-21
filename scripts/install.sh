#!/usr/bin/env bash
# Install skills from this repository into a target project or user directory.
# Portable across macOS, Linux, and Git Bash on Windows.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$(pwd)"
SCOPE="project"
DEST="all"
MODE="copy"
SELECTED=""
LIST_ONLY=0

usage() {
	cat <<'EOF'
Usage: scripts/install.sh [options]

  --target DIR       Project root to install into (default: current directory)
  --dest NAME        cursor | claude | agents | all (default: all)
  --global           Install into the user home skill directories
  --skills LIST      Comma-separated skill names (default: all promoted skills)
  --link             Symlink instead of copy (Unix; falls back to copy)
  --list             Print available skill names and exit
  -h, --help         Show this help

Examples:
  scripts/install.sh --target /path/to/project --dest cursor
  scripts/install.sh --global --dest claude --skills grill-with-docs,implement
EOF
}

while [[ $# -gt 0 ]]; do
	case "$1" in
		--target)
			TARGET="$2"
			shift 2
			;;
		--dest)
			DEST="$2"
			shift 2
			;;
		--global)
			SCOPE="global"
			shift
			;;
		--skills)
			SELECTED="$2"
			shift 2
			;;
		--link)
			MODE="link"
			shift
			;;
		--list)
			LIST_ONLY=1
			shift
			;;
		-h|--help)
			usage
			exit 0
			;;
		*)
			echo "Unknown option: $1" >&2
			usage >&2
			exit 1
			;;
	esac
done

collect_skills() {
	find "$REPO/skills" -name SKILL.md -print | sort
}

skill_name() {
	basename "$(dirname "$1")"
}

wanted() {
	local name="$1"
	if [[ -z "$SELECTED" ]]; then
		return 0
	fi
	local IFS=','
	local item
	for item in $SELECTED; do
		item="$(echo "$item" | tr -d '[:space:]')"
		if [[ "$item" == "$name" ]]; then
			return 0
		fi
	done
	return 1
}

if [[ "$LIST_ONLY" -eq 1 ]]; then
	while IFS= read -r skill_md; do
		skill_name "$skill_md"
	done < <(collect_skills)
	exit 0
fi

dest_dirs=()
add_dest() {
	dest_dirs+=("$1")
}

if [[ "$SCOPE" == "global" ]]; then
	case "$DEST" in
		cursor) add_dest "$HOME/.cursor/skills" ;;
		claude) add_dest "$HOME/.claude/skills" ;;
		agents) add_dest "$HOME/.agents/skills" ;;
		all)
			add_dest "$HOME/.cursor/skills"
			add_dest "$HOME/.claude/skills"
			add_dest "$HOME/.agents/skills"
			;;
		*)
			echo "Unknown --dest: $DEST" >&2
			exit 1
			;;
	esac
else
	TARGET="$(cd "$TARGET" && pwd)"
	case "$DEST" in
		cursor) add_dest "$TARGET/.cursor/skills" ;;
		claude) add_dest "$TARGET/.claude/skills" ;;
		agents) add_dest "$TARGET/.agents/skills" ;;
		all)
			add_dest "$TARGET/.cursor/skills"
			add_dest "$TARGET/.claude/skills"
			add_dest "$TARGET/.agents/skills"
			;;
		*)
			echo "Unknown --dest: $DEST" >&2
			exit 1
			;;
	esac
fi

installed=0
while IFS= read -r skill_md; do
	src="$(dirname "$skill_md")"
	name="$(skill_name "$skill_md")"
	if ! wanted "$name"; then
		continue
	fi
	for dest_root in "${dest_dirs[@]}"; do
		mkdir -p "$dest_root"
		target="$dest_root/$name"
		rm -rf "$target"
		if [[ "$MODE" == "link" ]]; then
			if ln -s "$src" "$target" 2>/dev/null; then
				echo "linked $name -> $src ($dest_root)"
			else
				cp -R "$src" "$target"
				echo "copied $name -> $target (symlink unavailable)"
			fi
		else
			cp -R "$src" "$target"
			echo "copied $name -> $target"
		fi
	done
	installed=$((installed + 1))
done < <(collect_skills)

if [[ "$installed" -eq 0 ]]; then
	echo "No matching skills installed." >&2
	exit 1
fi

echo "Installed $installed skill(s)."
