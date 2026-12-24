#!/usr/bin/env bash
# Run the /harness loop from .harness.env, with at most one retry on exit 2 or 3.
# Never merges, never stores API keys, and never sources unknown keys.

set -euo pipefail

ALLOWED_KEYS=" AGENT_CMD EVAL_CMD HARNESS_CHECK_CMD MAX_LOOPS MAX_STUCK "
REQUIRED_KEYS="AGENT_CMD EVAL_CMD"

script_dir="$(cd "$(dirname "$0")" && pwd)"
skill_dir="$(cd "${script_dir}/.." && pwd)"
template="${skill_dir}/templates/harness.env.example"

usage() {
	echo "ERROR: usage: run-l-harness.sh <task>"
	exit 1
}

if [[ $# -ne 1 ]]; then
	usage
fi

task="$1"
if [[ ! "$task" =~ ^[a-z0-9]+([._-][a-z0-9]+)*$ ]]; then
	echo "ERROR: TASK must be a lowercase slug (letters, digits, '.', '_' or '-')"
	exit 1
fi

if ! repo_root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
	echo "ERROR: not a git repository"
	exit 1
fi

cd "$repo_root"

find_harness() {
	local sibling="${skill_dir}/../harness/scripts/harness.sh"
	local vendored="${repo_root}/scripts/harness/harness.sh"
	if [[ -f "$sibling" ]]; then
		cd "$(dirname "$sibling")" && pwd
		return 0
	fi
	if [[ -f "$vendored" ]]; then
		cd "$(dirname "$vendored")" && pwd
		return 0
	fi
	return 1
}

ensure_gitignore() {
	local gitignore="${repo_root}/.gitignore"
	if [[ -f "$gitignore" ]] && grep -qx '.harness.env' "$gitignore"; then
		return 0
	fi
	if [[ -f "$gitignore" ]] && [[ -s "$gitignore" ]] && [[ "$(tail -c 1 "$gitignore" | wc -l)" -eq 0 ]]; then
		printf '\n' >>"$gitignore"
	fi
	printf '.harness.env\n' >>"$gitignore"
}

if [[ ! -f "${repo_root}/.harness.env" ]]; then
	if [[ ! -f "$template" ]]; then
		echo "ERROR: missing ${template}"
		exit 1
	fi
	cp "$template" "${repo_root}/.harness.env"
	ensure_gitignore
	echo "ERROR: missing .harness.env"
	echo "Created .harness.env from the template and added it to .gitignore."
	echo "Fill AGENT_CMD and EVAL_CMD in .harness.env, keep API keys in the environment, then re-run."
	exit 1
fi

ensure_gitignore

load_harness_env() {
	local line key value lineno=0
	AGENT_CMD=""
	EVAL_CMD=""
	HARNESS_CHECK_CMD=""
	MAX_LOOPS=""
	MAX_STUCK=""

	while IFS= read -r line || [[ -n "$line" ]]; do
		lineno=$((lineno + 1))
		line="${line%$'\r'}"
		if [[ "$line" =~ ^[[:space:]]*$ ]] || [[ "$line" =~ ^[[:space:]]*# ]]; then
			continue
		fi
		if [[ "$line" =~ ^[[:space:]]*export[[:space:]]+ ]]; then
			line="${line#*export}"
			line="${line#"${line%%[![:space:]]*}"}"
		fi
		if [[ ! "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
			echo "ERROR: .harness.env line ${lineno} is not KEY=value"
			exit 1
		fi
		key="${BASH_REMATCH[1]}"
		value="${BASH_REMATCH[2]}"
		if [[ "$ALLOWED_KEYS" != *" ${key} "* ]]; then
			echo "ERROR: disallowed key ${key} in .harness.env (allowed: AGENT_CMD EVAL_CMD HARNESS_CHECK_CMD MAX_LOOPS MAX_STUCK)"
			exit 1
		fi
		if [[ "$value" == *'$('* || "$value" == *'`'* ]]; then
			echo "WARN: .harness.env ${key} contains command substitution; keep API keys out of this file"
		fi
		if [[ "$value" =~ ^\"(.*)\"$ ]]; then
			value="${BASH_REMATCH[1]}"
		elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
			value="${BASH_REMATCH[1]}"
		fi
		printf -v "$key" '%s' "$value"
	done <"${repo_root}/.harness.env"
}

load_harness_env

for key in $REQUIRED_KEYS; do
	if [[ -z "${!key}" ]]; then
		echo "ERROR: ${key} is required in .harness.env"
		echo "Fill .harness.env, keep API keys in the environment, then re-run."
		exit 1
	fi
done

if [[ -n "$MAX_LOOPS" && ! "$MAX_LOOPS" =~ ^[1-9][0-9]*$ ]]; then
	echo "ERROR: MAX_LOOPS must be a positive integer"
	exit 1
fi
if [[ -n "$MAX_STUCK" && ! "$MAX_STUCK" =~ ^[1-9][0-9]*$ ]]; then
	echo "ERROR: MAX_STUCK must be a positive integer"
	exit 1
fi

if ! harness_scripts="$(find_harness)"; then
	echo "ERROR: cannot find harness.sh (looked for sibling ../harness and vendored scripts/harness/)"
	exit 1
fi

export AGENT_CMD EVAL_CMD
if [[ -n "$HARNESS_CHECK_CMD" ]]; then
	export HARNESS_CHECK_CMD
fi
if [[ -n "$MAX_LOOPS" ]]; then
	export MAX_LOOPS
fi
if [[ -n "$MAX_STUCK" ]]; then
	export MAX_STUCK
fi
export TASK="$task"

run_once() {
	local output status
	set +e
	output="$(bash "${harness_scripts}/harness.sh" "$task" 2>&1)"
	status=$?
	set -e
	printf '%s\n' "$output"
	last_output="$output"
	last_status="$status"
	last_worktree="$(printf '%s\n' "$output" | awk '/^worktree: / { print substr($0, 11) }' | tail -n 1)"
	last_branch="$(printf '%s\n' "$output" | awk '/^branch: / { print substr($0, 9) }' | tail -n 1)"
}

worktrees=()
branches=()
last_output=""
last_status=1
last_worktree=""
last_branch=""

run_once
worktrees+=("${last_worktree}")
branches+=("${last_branch}")
final_status="$last_status"
final_worktree="$last_worktree"
final_branch="$last_branch"
final_output="$last_output"

if [[ "$final_status" -eq 2 || "$final_status" -eq 3 ]]; then
	echo "RETRY: harness exited ${final_status}; starting one automatic retry on a new worktree"
	# harness.sh names the worktree with a one-second timestamp.
	sleep 1
	run_once
	worktrees+=("${last_worktree}")
	branches+=("${last_branch}")
	final_status="$last_status"
	final_worktree="$last_worktree"
	final_branch="$last_branch"
	final_output="$last_output"
fi

failing="none"
eval_fails=""
if [[ -n "$final_worktree" && -f "${final_worktree}/docs/specs/${task}.features.json" ]]; then
	if command -v node >/dev/null 2>&1; then
		failing="$(
			node -e '
				const fs = require("fs");
				const features = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
				const ids = features.filter((feature) => feature.passes !== true).map((feature) => feature.id);
				process.stdout.write(ids.length ? ids.join(" ") : "none");
			' "${final_worktree}/docs/specs/${task}.features.json"
		)"
	fi
fi
if [[ -n "$final_worktree" && -f "${final_worktree}/docs/specs/${task}.state.md" ]]; then
	eval_fails="$(grep '^EVAL FAIL ' "${final_worktree}/docs/specs/${task}.state.md" || true)"
fi

echo "=== l-harness summary ==="
echo "final exit: ${final_status}"
index=1
for path in "${worktrees[@]}"; do
	echo "worktree: ${path:-unknown}"
	echo "branch: ${branches[$((index - 1))]:-unknown}"
	index=$((index + 1))
done
echo "still failing: ${failing}"
if [[ -n "$eval_fails" ]]; then
	echo "latest EVAL FAIL:"
	printf '%s\n' "$eval_fails"
else
	echo "latest EVAL FAIL: none"
fi

if [[ "$final_status" -eq 1 ]]; then
	error_line="$(printf '%s\n' "$final_output" | grep '^ERROR:' | tail -n 1 || true)"
	if [[ -n "$error_line" ]]; then
		echo "$error_line"
	fi
fi

exit "$final_status"
