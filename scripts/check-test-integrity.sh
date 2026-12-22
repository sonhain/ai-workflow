#!/usr/bin/env bash
# Fail if existing test files were edited, deleted, renamed, skipped, or weakened
# without an explicit human override.

set -euo pipefail

usage() {
	cat <<'EOF'
Usage: scripts/check-test-integrity.sh [options]

Compare the working tree and commits against a base ref and fail if any
existing tracked test file was modified, deleted, renamed, skipped, or
weakened without explicit human approval.

Options:
  --base <ref>         Base ref to compare against. Default: git merge-base
                       of main (or origin/main) and HEAD. If currently on
                       main with uncommitted edits, the base is HEAD.
  --allow-file <path>  Allow edits to this existing test file. Repeatable.
  -h, --help           Show this help.

Overrides (logged when used):
  --allow-file <path>
  .ai/test-edit-approved   one approved test path per line
  ALLOW_TEST_EDIT=1        allow every existing test-file change

Test files:
  tests/**, **/__tests__/**, *.test.*, *.spec.*, *_test.*, *.snap

Brand-new untracked or added test files are allowed so TDD can write tests.

Exit status:
  0  no forbidden test-file changes
  1  integrity violation or usage error
EOF
}

die() {
	echo "error: $*" >&2
	exit 1
}

normalize_path() {
	local path="$1"
	path="${path#./}"
	path="${path//\\//}"
	printf '%s\n' "$path"
}

is_test_file() {
	local path base
	path="$(normalize_path "$1")"
	base="${path##*/}"

	case "$path" in
		tests/*|*/tests/*|__tests__/*|*/__tests__/*)
			return 0
			;;
	esac

	case "$base" in
		*.snap|*.test.*|*.spec.*|*_test.*)
			return 0
			;;
	esac

	return 1
}

repo_root() {
	git rev-parse --show-toplevel 2>/dev/null || die "not inside a git repository"
}

current_branch() {
	git rev-parse --abbrev-ref HEAD 2>/dev/null || printf 'HEAD\n'
}

resolve_main_ref() {
	if git rev-parse --verify --quiet main >/dev/null; then
		printf 'main\n'
		return 0
	fi
	if git rev-parse --verify --quiet origin/main >/dev/null; then
		printf 'origin/main\n'
		return 0
	fi
	if git rev-parse --verify --quiet master >/dev/null; then
		printf 'master\n'
		return 0
	fi
	if git rev-parse --verify --quiet origin/master >/dev/null; then
		printf 'origin/master\n'
		return 0
	fi
	return 1
}

detect_base() {
	local branch main_ref merge_base
	branch="$(current_branch)"
	if main_ref="$(resolve_main_ref)"; then
		merge_base="$(git merge-base "$main_ref" HEAD)"
		if [[ "$branch" == "main" || "$branch" == "master" ]]; then
			printf 'HEAD\n'
			return 0
		fi
		printf '%s\n' "$merge_base"
		return 0
	fi
	printf 'HEAD\n'
}

load_approved_file() {
	local file="$1"
	local line
	[[ -f "$file" ]] || return 0
	while IFS= read -r line || [[ -n "$line" ]]; do
		line="${line%%#*}"
		line="${line#"${line%%[![:space:]]*}"}"
		line="${line%"${line##*[![:space:]]}"}"
		[[ -n "$line" ]] || continue
		APPROVED+=("$(normalize_path "$line")")
	done <"$file"
}

is_approved() {
	local path approved
	path="$(normalize_path "$1")"
	if [[ "${ALLOW_TEST_EDIT:-}" == "1" ]]; then
		return 0
	fi
	for approved in "${APPROVED[@]+"${APPROVED[@]}"}"; do
		if [[ "$path" == "$approved" ]]; then
			return 0
		fi
	done
	return 1
}

existed_at_base() {
	local path="$1"
	git cat-file -e "${BASE}:${path}" 2>/dev/null
}

record_violation() {
	VIOLATIONS+=("$1")
}

BASE=""
APPROVED=()
VIOLATIONS=()

while [[ $# -gt 0 ]]; do
	case "$1" in
		--base)
			[[ $# -ge 2 ]] || die "--base requires a ref"
			BASE="$2"
			shift 2
			;;
		--allow-file)
			[[ $# -ge 2 ]] || die "--allow-file requires a path"
			APPROVED+=("$(normalize_path "$2")")
			shift 2
			;;
		-h|--help)
			usage
			exit 0
			;;
		*)
			die "unknown option: $1"
			;;
	esac
done

ROOT="$(repo_root)"
cd "$ROOT"

if [[ -z "$BASE" ]]; then
	BASE="$(detect_base)"
fi

git rev-parse --verify --quiet "${BASE}^{commit}" >/dev/null || die "base ref does not resolve: $BASE"

load_approved_file "$ROOT/.ai/test-edit-approved"

if [[ "${ALLOW_TEST_EDIT:-}" == "1" ]]; then
	echo "check-test-integrity: ALLOW_TEST_EDIT=1 override is active; existing test edits are permitted." >&2
fi

if [[ ${#APPROVED[@]} -gt 0 ]]; then
	echo "check-test-integrity: approved test-file overrides:" >&2
	for approved in "${APPROVED[@]}"; do
		echo "  - $approved" >&2
	done
fi

# Tracked changes vs base, including the working tree. Rename detection on.
while IFS=$'\t' read -r status path extra; do
	[[ -n "${status:-}" ]] || continue
	old_path=""
	new_path="$path"
	case "$status" in
		R*|C*)
			old_path="$path"
			new_path="${extra:-}"
			;;
	esac

	if [[ -n "$old_path" ]] && is_test_file "$old_path" && existed_at_base "$old_path"; then
		if ! is_approved "$old_path" && ! is_approved "$new_path"; then
			record_violation "renamed existing test file: $old_path -> $new_path"
		fi
		continue
	fi

	if is_test_file "$new_path" && existed_at_base "$new_path"; then
		if is_approved "$new_path"; then
			continue
		fi
		case "$status" in
			D*)
				record_violation "deleted existing test file: $new_path"
				;;
			*)
				record_violation "modified existing test file: $new_path ($status)"
				;;
		esac
	fi
done < <(git diff --name-status -M --diff-filter=ACDMRTUXB "$BASE")

# Untracked files: brand-new tests are allowed, but skip markers are not.
while IFS= read -r path; do
	[[ -n "$path" ]] || continue
	if is_approved "$path"; then
		continue
	fi
	if [[ -f "$path" ]] && grep -Eq '\.skip\(|\.only\(|xit\(|xdescribe\(|test\.skip|it\.skip|@pytest\.mark\.skip|t\.Skip\(' "$path"; then
		if is_test_file "$path"; then
			record_violation "new test file adds skip/only marker: $path"
		fi
	fi
done < <(git ls-files --others --exclude-standard)

# Diff content: added skip/only markers, removed assert/expect in existing tests.
while IFS= read -r line; do
	[[ "$line" == diff\ --git* ]] && continue
	if [[ "$line" == +++\ * ]]; then
		current_file="${line#+++ }"
		current_file="${current_file#b/}"
		continue
	fi
	if [[ "$line" == ---\ * ]]; then
		continue
	fi
	[[ -n "${current_file:-}" ]] || continue
	if is_approved "$current_file"; then
		continue
	fi

	if [[ "$line" == +* && "$line" != +++* ]]; then
		added="${line#+}"
		if printf '%s\n' "$added" | grep -Eq '\.skip\(|\.only\(|xit\(|xdescribe\(|test\.skip|it\.skip|@pytest\.mark\.skip|t\.Skip\('; then
			record_violation "diff adds test-skipping pattern in $current_file: $added"
		fi
	fi

	if [[ "$line" == -* && "$line" != ---* ]]; then
		removed="${line#-}"
		if is_test_file "$current_file" && existed_at_base "$current_file"; then
			if printf '%s\n' "$removed" | grep -Eq 'assert|expect'; then
				record_violation "diff removes assert/expect line in existing test $current_file: $removed"
			fi
		fi
	fi
done < <(git diff -U0 --no-color "$BASE")

if [[ ${#VIOLATIONS[@]} -gt 0 ]]; then
	echo "TEST INTEGRITY FAILURE" >&2
	echo "Existing test files must not be edited, deleted, renamed, skipped, or weakened to make a failing test pass." >&2
	echo "Fix production code, or get explicit human approval and record it with --allow-file, .ai/test-edit-approved, or ALLOW_TEST_EDIT=1." >&2
	echo "Base: $BASE" >&2
	echo >&2
	for item in "${VIOLATIONS[@]}"; do
		echo " - $item" >&2
	done
	exit 1
fi

echo "check-test-integrity: ok (base $BASE)"
exit 0
