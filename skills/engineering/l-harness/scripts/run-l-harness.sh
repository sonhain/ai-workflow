#!/usr/bin/env bash
# Run the /harness loop from .harness.env, with at most one retry on exit 2 or 3.
# Never merges, never stores API keys, and never sources unknown keys.
# --auto fills unset AGENT_CMD / EVAL_CMD with unattended defaults.
# --status prints progress from the newest harness worktree.

set -euo pipefail

ALLOWED_KEYS=" AGENT_CMD EVAL_CMD HARNESS_CHECK_CMD MAX_LOOPS MAX_STUCK ROUND_TIMEOUT_SEC EVAL_TIMEOUT_SEC MAX_TOTAL_MIN SETUP_TIMEOUT_SEC HARNESS_SETUP_CMD HARNESS_APP_CMD HARNESS_APP_URL HARNESS_UI HARNESS_USAGE_REGEX HARNESS_AUTO HARNESS_AGENT HARNESS_BASH HARNESS_STRIP_NESTED HARNESS_DOCTOR_TIMEOUT_SEC HARNESS_WORKERS HARNESS_FEATURE_MAX_FAILS HARNESS_FEATURE_MAX_LOOPS HARNESS_MERGE_VERIFY_CMD HARNESS_REUSE_NODE_MODULES HARNESS_HEARTBEAT_SEC HARNESS_EVALUATE_FIRST "
REQUIRED_KEYS="AGENT_CMD EVAL_CMD"

script_dir="$(cd "$(dirname "$0")" && pwd)"
skill_dir="$(cd "${script_dir}/.." && pwd)"
template="${skill_dir}/templates/harness.env.example"

# to_native_path is loaded after the harness scripts directory is known.
to_native_path() {
	local value="$1"
	if command -v cygpath >/dev/null 2>&1; then
		cygpath -m "$value"
	else
		printf '%s' "$value"
	fi
}

usage() {
	echo "ERROR: usage: run-l-harness.sh <task> [--auto] [--agent agy|claude|codex|cursor] [--allow-mixed-agents] [--resume-from <branch>]"
	echo "ERROR: usage: run-l-harness.sh --status <task>"
	echo "ERROR: usage: run-l-harness.sh --diagram <task>"
	echo "ERROR: usage: run-l-harness.sh --accept <id,id> --task <task>"
	echo "ERROR: usage: run-l-harness.sh --accept <id,id> <task>"
	echo "ERROR: usage: run-l-harness.sh --cleanup <runId> [--dry-run] [--include-integration]"
	echo "ERROR: usage: run-l-harness.sh --doctor [task] [--agent agy|claude|codex|cursor]"
	exit 1
}

auto_flag=0
status_mode=0
diagram_mode=0
doctor_mode=0
accept_mode=0
cleanup_mode=0
accept_ids=""
cleanup_run_id=""
cleanup_args=()
allow_mixed=0
flag_agent=""
resume_from=""
task=""

while [[ $# -gt 0 ]]; do
	case "$1" in
		--auto)
			auto_flag=1
			shift
			;;
		--status)
			status_mode=1
			shift
			;;
		--diagram)
			diagram_mode=1
			shift
			;;
		--accept)
			accept_mode=1
			[[ $# -ge 2 && -n "$2" ]] || { echo "ERROR: --accept requires comma-separated feature ids"; exit 1; }
			accept_ids="$2"
			shift 2
			;;
		--cleanup)
			cleanup_mode=1
			[[ $# -ge 2 && -n "$2" ]] || { echo "ERROR: --cleanup requires a runId"; exit 1; }
			cleanup_run_id="$2"
			shift 2
			;;
		--dry-run)
			cleanup_args+=(--dry-run)
			shift
			;;
		--include-integration)
			cleanup_args+=(--include-integration)
			shift
			;;
		--task)
			[[ $# -ge 2 && -n "$2" ]] || { echo "ERROR: --task requires a task slug"; exit 1; }
			task="$2"
			shift 2
			;;
		--doctor)
			doctor_mode=1
			shift
			;;
		--agent)
			[[ $# -ge 2 ]] || { echo "ERROR: --agent requires agy, claude, codex, or cursor"; exit 1; }
			flag_agent="$2"
			shift 2
			;;
		--allow-mixed-agents)
			allow_mixed=1
			shift
			;;
		--resume-from)
			[[ $# -ge 2 && -n "$2" ]] || { echo "ERROR: --resume-from requires a branch name"; exit 1; }
			resume_from="$2"
			shift 2
			;;
		-h|--help)
			usage
			;;
		--)
			shift
			break
			;;
		-*)
			echo "ERROR: unknown option: $1"
			usage
			;;
		*)
			if [[ -n "$task" ]]; then
				usage
			fi
			task="$1"
			shift
			;;
	esac
done

if [[ -z "$task" && "$doctor_mode" -ne 1 && "$cleanup_mode" -ne 1 ]]; then
	usage
fi

if [[ -n "$task" && ! "$task" =~ ^[a-z0-9]+([._-][a-z0-9]+)*$ ]]; then
	echo "ERROR: TASK must be a lowercase slug (letters, digits, '.', '_' or '-')"
	exit 1
fi

if [[ "$diagram_mode" -eq 1 && -z "$task" ]]; then
	echo "ERROR: --diagram requires a task slug"
	exit 1
fi

if ! repo_root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
	echo "ERROR: not a git repository"
	exit 1
fi

cd "$repo_root"

# Restore Git/node on Windows when PATH was stripped (no-make tests).
if [[ -f "${skill_dir}/../harness/scripts/path-normalize.sh" ]]; then
	# shellcheck source=/dev/null
	source "${skill_dir}/../harness/scripts/path-normalize.sh"
elif [[ -f "${repo_root}/scripts/harness/path-normalize.sh" ]]; then
	# shellcheck source=/dev/null
	source "${repo_root}/scripts/harness/path-normalize.sh"
fi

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

find_harness_skill() {
	local sibling="${skill_dir}/../harness"
	if [[ -f "${sibling}/prompts/generator.md" ]]; then
		cd "$sibling" && pwd
		return 0
	fi
	return 1
}

newest_worktree() {
	local newest=""
	local candidate
	shopt -s nullglob
	for candidate in "${repo_root}/.worktrees/h-${task}-"*/loop; do
		if [[ -d "$candidate" ]]; then
			if [[ -z "$newest" || "$candidate" > "$newest" ]]; then
				newest="$candidate"
			fi
		fi
	done
	shopt -u nullglob
	printf '%s' "$newest"
}

print_status() {
	local worktree log_file features_file last_line round feature
	if [[ -d "${repo_root}/.harness/runs/${task}" ]] && command -v node >/dev/null 2>&1; then
		if node "$(to_native_path "$(find_harness)/scheduler-status.mjs")" "$(to_native_path "$repo_root")" "$task"; then
			return 0
		fi
	fi
	worktree="$(newest_worktree)"
	if [[ -z "$worktree" ]]; then
		echo "ERROR: no harness worktree found for ${task}"
		exit 1
	fi
	log_file="${worktree}/docs/specs/${task}.harness-log.jsonl"
	features_file="${worktree}/docs/specs/${task}.features.json"
	echo "task: ${task}"
	echo "worktree: ${worktree}"
	echo "branch: swarm/$(basename "$(dirname "$worktree")")/loop"
	round="unknown"
	feature="unknown"
	last_line="none"
	if [[ -f "$log_file" ]]; then
		last_line="$(tail -n 1 "$log_file")"
		if command -v node >/dev/null 2>&1; then
			round="$(
				node -e '
					const fs = require("fs");
					const lines = fs.readFileSync(process.argv[1], "utf8").trim().split(/\n/).filter(Boolean);
					if (!lines.length) process.exit(0);
					const last = JSON.parse(lines[lines.length - 1]);
					process.stdout.write(String(last.round ?? "unknown"));
				' "$(to_native_path "$log_file")"
			)"
			feature="$(
				node -e '
					const fs = require("fs");
					const lines = fs.readFileSync(process.argv[1], "utf8").trim().split(/\n/).filter(Boolean);
					if (!lines.length) process.exit(0);
					const last = JSON.parse(lines[lines.length - 1]);
					process.stdout.write(String(last.feature ?? "unknown"));
				' "$(to_native_path "$log_file")"
			)"
		fi
	fi
	if [[ "$feature" == "unknown" && -f "$features_file" ]] && command -v node >/dev/null 2>&1; then
		feature="$(
			node -e '
				const fs = require("fs");
				let features = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
				if (features && Array.isArray(features.features)) features = features.features;
				const failing = features.find((item) => item.passes !== true);
				process.stdout.write(failing ? failing.id : "none");
			' "$(to_native_path "$features_file")"
		)"
	fi
	echo "round: ${round}"
	echo "feature: ${feature}"
	echo "last log: ${last_line}"
}

if [[ "$status_mode" -eq 1 ]]; then
	print_status
	exit 0
fi

if [[ "$diagram_mode" -eq 1 ]]; then
	if ! harness_scripts="$(find_harness)"; then
		echo "ERROR: cannot find harness scripts for --diagram"
		exit 1
	fi
	features_file="${repo_root}/docs/specs/${task}.features.json"
	if [[ ! -f "$features_file" ]]; then
		echo "ERROR: missing ${features_file}"
		exit 1
	fi
	if ! node "$(to_native_path "${harness_scripts}/verify-contract.mjs")" "$(to_native_path "$features_file")"; then
		echo "ERROR: features contract is invalid"
		exit 1
	fi
	node "$(to_native_path "${harness_scripts}/diagram.mjs")" "$task" --root "$(to_native_path "$repo_root")"
	exit $?
fi

if [[ "$accept_mode" -eq 1 ]]; then
	if [[ -z "$task" ]]; then
		echo "ERROR: --accept requires a task slug"
		exit 1
	fi
	if ! harness_scripts="$(find_harness)"; then
		echo "ERROR: cannot find harness scripts for --accept"
		exit 1
	fi
	export TASK="$task"
	export TARGET_DIR="$repo_root"
	node "$(to_native_path "${harness_scripts}/accept-features.mjs")" "$accept_ids"
	exit $?
fi

if [[ "$cleanup_mode" -eq 1 ]]; then
	if ! harness_scripts="$(find_harness)"; then
		echo "ERROR: cannot find harness scripts for --cleanup"
		exit 1
	fi
	export TARGET_DIR="$repo_root"
	node "$(to_native_path "${harness_scripts}/cleanup-worktrees.mjs")" "$cleanup_run_id" "${cleanup_args[@]}"
	exit $?
fi

doctor_line() {
	local level="$1"
	local message="$2"
	echo "${level}: ${message}"
	if [[ "$level" == "FAIL" ]]; then
		doctor_failed=1
	fi
}

resolve_bash_path() {
	local candidate
	if [[ -n "${HARNESS_BASH:-}" && -x "${HARNESS_BASH}" ]]; then
		printf '%s' "$HARNESS_BASH"
		return 0
	fi
	if command -v bash >/dev/null 2>&1; then
		command -v bash
		return 0
	fi
	for candidate in \
		"/c/Program Files/Git/bin/bash.exe" \
		"/c/Program Files/Git/usr/bin/bash.exe" \
		"C:/Program Files/Git/bin/bash.exe"; do
		if [[ -x "$candidate" ]]; then
			printf '%s' "$candidate"
			return 0
		fi
	done
	return 1
}

run_doctor() {
	local bash_path node_version harness_skill agent_kind cli
	doctor_failed=0
	echo "=== l-harness doctor ==="

	if bash_path="$(resolve_bash_path)"; then
		doctor_line PASS "bash: ${bash_path}"
	else
		doctor_line FAIL "bash not found (set HARNESS_BASH or install Git for Windows)"
	fi

	if command -v node >/dev/null 2>&1; then
		node_version="$(node -v 2>/dev/null || true)"
		doctor_line PASS "node: ${node_version}"
	else
		doctor_line FAIL "node is not on PATH"
	fi

	if command -v git >/dev/null 2>&1; then
		doctor_line PASS "git: $(git --version)"
	else
		doctor_line FAIL "git is not on PATH"
	fi

	if [[ -f "${repo_root}/.harness.env" ]]; then
		load_harness_env
		doctor_line PASS ".harness.env keys are allowlisted"
	else
		doctor_line FAIL ".harness.env is missing"
		AGENT_CMD=""
		EVAL_CMD=""
		HARNESS_AGENT=""
		HARNESS_SETUP_CMD=""
		HARNESS_BASH=""
	fi
	local doctor_timeout="${HARNESS_DOCTOR_TIMEOUT_SEC:-60}"
	if [[ ! "$doctor_timeout" =~ ^[1-9][0-9]*$ ]]; then
		doctor_line FAIL "HARNESS_DOCTOR_TIMEOUT_SEC must be a positive integer"
		return 1
	fi

	if harness_scripts="$(find_harness)" && [[ -f "${harness_scripts}/resolve-agent.sh" ]]; then
		# shellcheck source=/dev/null
		source "${harness_scripts}/resolve-agent.sh"
		if resolve_harness_agent "$flag_agent"; then
			agent_kind="$RESOLVED_AGENT"
			if [[ "$auto_flag" -eq 1 || "${HARNESS_AUTO}" == "1" ]]; then
				fill_auto_defaults || doctor_line FAIL "could not fill --auto defaults"
			fi
			if ! mismatch_out="$(check_agent_mismatch "$allow_mixed" 2>&1)"; then
				doctor_line FAIL "${mismatch_out:-AGENT_CMD/EVAL_CMD CLI does not match resolved agent ${RESOLVED_AGENT}}"
			fi
		else
			doctor_line FAIL "could not resolve agent; pass --agent agy|claude|codex|cursor"
			agent_kind=""
		fi
	else
		doctor_line FAIL "cannot find resolve-agent.sh"
		agent_kind=""
	fi
	cli="$agent_kind"
	cli_bin="$cli"
	if [[ "$cli" == "cursor" ]]; then
		cli_bin="$(cursor_cli_bin)"
	fi
	if [[ -n "$cli" ]]; then
		set +e
		ready_out="$(check_one_cli_ready "$cli" 2>&1)"
		ready_status=$?
		set -e
		if [[ "$ready_status" -eq 0 ]]; then
			doctor_line PASS "${cli_bin}: $("$cli_bin" --version 2>/dev/null | head -n 1)"
			if [[ "$cli" == "agy" ]]; then
				doctor_line WARN "auth: unverified"
			elif [[ "$cli" == "cursor" ]]; then
				doctor_line WARN "cursor-agent status is informational; official docs do not publish its exit code"
			else
				doctor_line PASS "auth: ${cli}"
			fi
		else
			doctor_line FAIL "${ready_out}"
		fi
		if [[ -n "$ready_out" && "$ready_out" != "auth: unverified" ]]; then
			printf '%s\n' "$ready_out"
		fi
	fi
	if [[ "$cli" == "agy" ]]; then
		doctor_line WARN "agy headless uses cached credentials; run interactive agy once first. Unauthenticated non-interactive runs exit with authentication required"
		doctor_line WARN "agy allow rules: https://antigravity.google/docs/cli/headless/ and https://antigravity.google/docs/cli/reference/ (--settings). Do not use --dangerously-skip-permissions except in an isolated VM."
	fi
	if [[ -n "$agent_kind" ]]; then
		doctor_line PASS "agent: ${RESOLVED_AGENT} (source: ${AGENT_SOURCE})"
	fi
	if [[ -n "$cli" ]] && command -v "$cli_bin" >/dev/null 2>&1 && harness_scripts="$(find_harness)"; then
		smoke_dir="$(mktemp -d "${TMPDIR:-/tmp}/harness-doctor.XXXXXX")"
		smoke_settings=""
		if [[ "$cli" == "agy" ]]; then
			node "$(to_native_path "${harness_scripts}/write-agy-settings.mjs")" \
				"$(to_native_path "${smoke_dir}/evaluator.json")" evaluator >/dev/null
			smoke_settings="$(to_native_path "${smoke_dir}/evaluator.json")"
			smoke_cmd="agy -p \"Run git --version and reply with its exact output.\" --sandbox --settings \"${smoke_settings}\" --output-format json --print-timeout ${doctor_timeout}s"
		elif [[ "$cli" == "codex" ]]; then
			smoke_cmd="codex exec --sandbox read-only \"Run git --version and reply with its exact output.\""
		elif [[ "$cli" == "cursor" ]]; then
			smoke_cmd="${cli_bin} -p --trust \"Run git --version and reply with its exact output.\""
		else
			smoke_cmd="claude -p \"Run git --version and reply with its exact output.\" --permission-mode plan"
		fi
		set +e
		smoke_out="$(bash -lc "$smoke_cmd" 2>&1)"
		smoke_status=$?
		set -e
		local smoke_response="$smoke_out"
		if [[ "$cli" == "agy" ]]; then
			smoke_response="$(printf '%s\n' "$smoke_out" | node -e 'let response=""; require("readline").createInterface({input:process.stdin}).on("line", line => { try { const value=JSON.parse(line); if (typeof value.response === "string") response=value.response; } catch {} }).on("close", () => process.stdout.write(response));')"
		fi
		if [[ -z "$(printf '%s' "$smoke_out" | tr -d '[:space:]')" ]]; then
			doctor_line FAIL "agent produced no output"
		elif grep -Eqi 'headless mode|print mode is disabled|Disable CLI headless' <<<"$smoke_out"; then
			doctor_line FAIL "Cursor headless mode is disabled by a team admin (Disable CLI headless mode). Ask an admin to allow agent -p, or use an interactive session."
			printf '%s\n' "$smoke_out"
		elif grep -Eqi 'denied_actions|permission denied|auto-denied|RunCommand.*denied|denied.*RunCommand' <<<"$smoke_out"; then
			doctor_line FAIL "headless smoke test hit a permission denial"
			printf '%s\n' "$smoke_out"
			doctor_line WARN "Allow the needed commands, then re-run --doctor. Docs: https://antigravity.google/docs/cli/headless/"
		elif ! grep -Eq 'git version [0-9]+\.[0-9]+' <<<"$smoke_response"; then
			doctor_line FAIL "headless smoke test did not return git --version output"
			printf '%s\n' "$smoke_out"
		elif [[ "$smoke_status" -eq 3 ]] || grep -Eqi 'print_timeout' <<<"$smoke_out"; then
			doctor_line WARN "headless smoke test returned git --version but timed out while closing (exit ${smoke_status})"
		elif [[ "$smoke_status" -ne 0 ]]; then
			doctor_line FAIL "headless smoke test exited ${smoke_status}"
			printf '%s\n' "$smoke_out"
		else
			doctor_line PASS "headless smoke test: $(grep -Eo 'git version [0-9]+\.[0-9]+([.0-9]*)?' <<<"$smoke_response" | head -n 1)"
		fi
		rm -rf "$smoke_dir"
	fi

	if harness_skill="$(find_harness_skill)"; then
		if [[ -f "${harness_skill}/prompts/generator.md" && -f "${harness_skill}/prompts/evaluator.md" ]]; then
			doctor_line PASS "prompt files: ${harness_skill}/prompts"
		else
			doctor_line FAIL "prompt files missing under ${harness_skill}/prompts"
		fi
	else
		doctor_line FAIL "cannot resolve harness skill directory"
	fi

	if [[ -f "${repo_root}/pnpm-lock.yaml" ]]; then
		doctor_line PASS "package manager: pnpm (pnpm-lock.yaml)"
	elif [[ -f "${repo_root}/package-lock.json" ]]; then
		doctor_line PASS "package manager: npm (package-lock.json)"
	elif [[ -f "${repo_root}/yarn.lock" ]]; then
		doctor_line PASS "package manager: yarn (yarn.lock)"
	else
		doctor_line WARN "no pnpm/npm/yarn lockfile; setup will skip unless HARNESS_SETUP_CMD is set"
	fi

	if [[ -f "${repo_root}/.gitignore" ]] && grep -Eq '(^|/)\.agents(/|$)' "${repo_root}/.gitignore"; then
		doctor_line WARN ".agents is gitignored; harness uses absolute HARNESS_SKILL_DIR from the main checkout"
	else
		doctor_line PASS ".agents is not gitignored"
	fi

	if [[ -n "$task" && -f "${repo_root}/docs/specs/${task}.features.json" ]]; then
		if command -v node >/dev/null 2>&1 && harness_scripts="$(find_harness)"; then
			if node "$(to_native_path "${harness_scripts}/verify-contract.mjs")" "$(to_native_path "${repo_root}/docs/specs/${task}.features.json")"; then
				doctor_line PASS "features contract for ${task}"
			else
				doctor_line FAIL "features contract for ${task} is invalid"
			fi
			# Warn when parallel MAX_LOOPS is below pending feature count (no behavior change).
			local max_loops_env pending_info loops_warn=0
			max_loops_env="$(
				if [[ -f "${repo_root}/.harness.env" ]]; then
					awk -F= '/^[[:space:]]*MAX_LOOPS=/{gsub(/[[:space:]]/,"",$2); print $2; exit}' "${repo_root}/.harness.env"
				fi
			)"
			set +e
			pending_info="$(
				node --input-type=module -e '
import { pathToFileURL } from "node:url";
const { isParallelContract, readContract } = await import(pathToFileURL(process.argv[1]).href);
const path = process.argv[2];
const maxLoops = process.argv[3];
if (!isParallelContract(path) || !maxLoops) process.exit(0);
const { features } = readContract(path);
const pending = features.filter((f) => f.passes !== true).length;
if (Number(maxLoops) < pending) {
  process.stdout.write(String(pending));
  process.exit(2);
}
' "$(to_native_path "${harness_scripts}/json-file.mjs")" "$(to_native_path "${repo_root}/docs/specs/${task}.features.json")" "${max_loops_env}"
			)"
			loops_warn=$?
			set -e
			if [[ "$loops_warn" -eq 2 ]]; then
				doctor_line WARN "MAX_LOOPS=${max_loops_env} < ${pending_info} pending features; parallel mode caps total agent rounds and may exit 3 early"
			fi
		fi
	fi

	if [[ "$doctor_failed" -eq 1 ]]; then
		echo "DOCTOR: FAIL"
		exit 1
	fi
	echo "DOCTOR: PASS"
	exit 0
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

if [[ "$doctor_mode" -ne 1 && ! -f "${repo_root}/.harness.env" ]]; then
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
	ROUND_TIMEOUT_SEC=""
	EVAL_TIMEOUT_SEC=""
	MAX_TOTAL_MIN=""
	HARNESS_APP_CMD=""
	HARNESS_APP_URL=""
	HARNESS_UI=""
	HARNESS_USAGE_REGEX=""
	HARNESS_AUTO=""
	HARNESS_AGENT=""
	HARNESS_SETUP_CMD=""
	SETUP_TIMEOUT_SEC=""
	HARNESS_BASH=""
	HARNESS_STRIP_NESTED=""
	HARNESS_DOCTOR_TIMEOUT_SEC=""
	HARNESS_WORKERS=""
	HARNESS_FEATURE_MAX_FAILS=""
	HARNESS_FEATURE_MAX_LOOPS=""
	HARNESS_MERGE_VERIFY_CMD=""
	HARNESS_REUSE_NODE_MODULES=""
	HARNESS_HEARTBEAT_SEC=""
	HARNESS_EVALUATE_FIRST=""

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
			echo "ERROR: disallowed key ${key} in .harness.env (allowed: ${ALLOWED_KEYS})"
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

warn_dangerous_cmd() {
	local name="$1"
	local value="$2"
	if [[ "$value" == *"--dangerously-skip-permissions"* || "$value" == *"bypassPermissions"* || "$value" == *"--yolo"* || "$value" == *"danger-full-access"* ]]; then
		echo "WARNING: ${name} uses a permission bypass that is only safe in an isolated VM or container"
	fi
	if [[ "$value" == *"--full-auto"* ]]; then
		echo "WARNING: ${name} contains --full-auto, which Codex no longer supports"
	fi
}

fill_auto_defaults() {
	local harness_skill prompts eval_prompt agent_kind
	agent_kind="${RESOLVED_AGENT:-${HARNESS_AGENT:-}}"
	if [[ "$agent_kind" != "claude" && "$agent_kind" != "codex" && "$agent_kind" != "agy" && "$agent_kind" != "cursor" ]]; then
		echo "ERROR: HARNESS_AGENT must be claude, codex, agy, or cursor"
		exit 1
	fi
	if ! harness_skill="$(find_harness_skill)"; then
		echo "ERROR: --auto needs the harness skill prompts (install /harness beside /l-harness)"
		exit 1
	fi
	export HARNESS_SKILL_DIR="$harness_skill"
	if [[ -z "$AGENT_CMD" ]]; then
		if [[ "$agent_kind" == "codex" ]]; then
			AGENT_CMD='codex exec --sandbox workspace-write --approve-for-me "$HARNESS_PROMPT"'
		elif [[ "$agent_kind" == "agy" ]]; then
			AGENT_CMD='agy -p "$HARNESS_PROMPT" --sandbox --settings "$HARNESS_AGY_SETTINGS" --output-format json --print-timeout 15m'
		elif [[ "$agent_kind" == "cursor" ]]; then
			AGENT_CMD="$(cursor_cli_bin)"' -p --force --trust "$HARNESS_PROMPT"'
		else
			AGENT_CMD='claude -p "$HARNESS_PROMPT" --permission-mode auto'
		fi
	fi
	if [[ -z "$EVAL_CMD" ]]; then
		if [[ "$agent_kind" == "codex" ]]; then
			if [[ "${HARNESS_UI:-0}" == "1" ]]; then
				EVAL_CMD='codex exec --sandbox workspace-write --approve-for-me "$HARNESS_PROMPT"'
			else
				EVAL_CMD='codex exec --sandbox read-only "$HARNESS_PROMPT"'
			fi
		elif [[ "$agent_kind" == "agy" ]]; then
			EVAL_CMD='agy -p "$HARNESS_PROMPT" --sandbox --settings "$HARNESS_AGY_EVAL_SETTINGS" --output-format json --print-timeout 10m'
		elif [[ "$agent_kind" == "cursor" ]]; then
			EVAL_CMD="$(cursor_cli_bin)"' -p --mode ask --trust "$HARNESS_PROMPT"'
		else
			EVAL_CMD='claude -p "$HARNESS_PROMPT" --permission-mode plan'
		fi
	fi
}

if [[ "$doctor_mode" -eq 1 ]]; then
	run_doctor
fi

load_harness_env

if ! harness_scripts="$(find_harness)"; then
	echo "ERROR: cannot find harness.sh (looked for sibling ../harness and vendored scripts/harness/)"
	exit 1
fi
# shellcheck source=/dev/null
source "${harness_scripts}/resolve-agent.sh"

if ! resolve_harness_agent "$flag_agent"; then
	exit 1
fi
if [[ "$auto_flag" -eq 1 || "${HARNESS_AUTO}" == "1" ]]; then
	fill_auto_defaults
fi

for key in $REQUIRED_KEYS; do
	if [[ -z "${!key}" ]]; then
		echo "ERROR: ${key} is required in .harness.env"
		echo "Fill .harness.env, keep API keys in the environment, then re-run."
		exit 1
	fi
done

warn_dangerous_cmd AGENT_CMD "$AGENT_CMD"
warn_dangerous_cmd EVAL_CMD "$EVAL_CMD"

if ! check_agent_mismatch "$allow_mixed"; then
	exit 1
fi
if ! check_agent_cli_ready "$allow_mixed"; then
	exit 1
fi
print_resolved_agent
export HARNESS_AGENT="$RESOLVED_AGENT"
export HARNESS_AGENT_SOURCE="$AGENT_SOURCE"
export HARNESS_GENERATOR_AGENT="${GENERATOR_AGENT:-$RESOLVED_AGENT}"
export HARNESS_EVALUATOR_AGENT="${EVALUATOR_AGENT:-$RESOLVED_AGENT}"

require_positive() {
	local name="$1"
	local value="$2"
	if [[ -n "$value" && ! "$value" =~ ^[1-9][0-9]*$ ]]; then
		echo "ERROR: ${name} must be a positive integer"
		exit 1
	fi
}

require_positive MAX_LOOPS "$MAX_LOOPS"
require_positive MAX_STUCK "$MAX_STUCK"
require_positive ROUND_TIMEOUT_SEC "$ROUND_TIMEOUT_SEC"
require_positive EVAL_TIMEOUT_SEC "$EVAL_TIMEOUT_SEC"
require_positive MAX_TOTAL_MIN "$MAX_TOTAL_MIN"
require_positive SETUP_TIMEOUT_SEC "$SETUP_TIMEOUT_SEC"
require_positive HARNESS_WORKERS "$HARNESS_WORKERS"
require_positive HARNESS_FEATURE_MAX_FAILS "$HARNESS_FEATURE_MAX_FAILS"
require_positive HARNESS_FEATURE_MAX_LOOPS "$HARNESS_FEATURE_MAX_LOOPS"
require_positive HARNESS_HEARTBEAT_SEC "$HARNESS_HEARTBEAT_SEC"
if [[ -n "$HARNESS_WORKERS" && "$HARNESS_WORKERS" -gt 4 ]]; then
	echo "ERROR: HARNESS_WORKERS must be at most 4"
	exit 1
fi

if [[ -n "$HARNESS_UI" && "$HARNESS_UI" != "0" && "$HARNESS_UI" != "1" ]]; then
	echo "ERROR: HARNESS_UI must be 0 or 1"
	exit 1
fi
if [[ -n "$HARNESS_AUTO" && "$HARNESS_AUTO" != "0" && "$HARNESS_AUTO" != "1" ]]; then
	echo "ERROR: HARNESS_AUTO must be 0 or 1"
	exit 1
fi
if [[ -n "$HARNESS_AGENT" && "$HARNESS_AGENT" != "claude" && "$HARNESS_AGENT" != "codex" && "$HARNESS_AGENT" != "agy" && "$HARNESS_AGENT" != "cursor" ]]; then
	echo "ERROR: HARNESS_AGENT must be claude, codex, agy, or cursor"
	exit 1
fi

export AGENT_CMD EVAL_CMD
export HARNESS_AGENT HARNESS_AGENT_SOURCE
if [[ -n "$HARNESS_CHECK_CMD" ]]; then
	export HARNESS_CHECK_CMD
fi
if [[ -n "$MAX_LOOPS" ]]; then
	export MAX_LOOPS
elif [[ -f "docs/specs/${task}.features.json" ]] && command -v node >/dev/null 2>&1; then
	feature_count="$(node -e 'try { let d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if (d && d.features) d=d.features; if (Array.isArray(d)) console.log(d.length); } catch {}' "docs/specs/${task}.features.json" 2>/dev/null || true)"
	if [[ -n "$feature_count" && "$feature_count" =~ ^[1-9][0-9]*$ ]]; then
		echo "HINT: MAX_LOOPS not set; suggested MAX_LOOPS=$((feature_count * 2)) (2 x ${feature_count} features)"
	fi
fi
if [[ -n "$MAX_STUCK" ]]; then
	export MAX_STUCK
fi
if [[ -n "$ROUND_TIMEOUT_SEC" ]]; then
	export ROUND_TIMEOUT_SEC
fi
if [[ -n "$EVAL_TIMEOUT_SEC" ]]; then
	export EVAL_TIMEOUT_SEC
fi
if [[ -n "$MAX_TOTAL_MIN" ]]; then
	export MAX_TOTAL_MIN
fi
if [[ -n "$HARNESS_APP_CMD" ]]; then
	export HARNESS_APP_CMD
fi
if [[ -n "$HARNESS_APP_URL" ]]; then
	export HARNESS_APP_URL
fi
if [[ -n "$HARNESS_UI" ]]; then
	export HARNESS_UI
fi
if [[ -n "$HARNESS_USAGE_REGEX" ]]; then
	export HARNESS_USAGE_REGEX
fi
if [[ -n "$HARNESS_SETUP_CMD" ]]; then
	export HARNESS_SETUP_CMD
fi
if [[ -n "$SETUP_TIMEOUT_SEC" ]]; then
	export SETUP_TIMEOUT_SEC
fi
if [[ -n "$HARNESS_BASH" ]]; then
	export HARNESS_BASH
fi
if [[ -n "$HARNESS_STRIP_NESTED" ]]; then
	export HARNESS_STRIP_NESTED
fi
if [[ -n "$HARNESS_EVALUATE_FIRST" && "$HARNESS_EVALUATE_FIRST" != "0" && "$HARNESS_EVALUATE_FIRST" != "1" ]]; then
	echo "ERROR: HARNESS_EVALUATE_FIRST must be 0 or 1"
	exit 1
fi
export HARNESS_WORKERS HARNESS_FEATURE_MAX_FAILS HARNESS_FEATURE_MAX_LOOPS HARNESS_MERGE_VERIFY_CMD HARNESS_REUSE_NODE_MODULES HARNESS_HEARTBEAT_SEC HARNESS_EVALUATE_FIRST
if harness_skill="$(find_harness_skill)"; then
	export HARNESS_SKILL_DIR="$harness_skill"
fi
export TASK="$task"

run_once() {
	local output status
	local extra_args=()
	if [[ "$allow_mixed" -eq 1 ]]; then
		extra_args+=(--allow-mixed-agents)
	fi
	if [[ -n "$resume_from" ]]; then
		export HARNESS_RESUME_FROM="$resume_from"
	fi
	set +e
	output="$(bash "${harness_scripts}/harness.sh" "$task" --agent "$RESOLVED_AGENT" "${extra_args[@]}" 2>&1)"
	status=$?
	set -e
	printf '%s\n' "$output"
	last_output="$output"
	last_status="$status"
	last_worktree="$(printf '%s\n' "$output" | awk '/^worktree: / { print substr($0, 11) }' | tail -n 1)"
	last_branch="$(printf '%s\n' "$output" | awk '/^branch: / { print substr($0, 9) }' | tail -n 1)"
	if [[ -n "$last_branch" ]]; then
		resume_from="$last_branch"
	fi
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
	parallel_retry=0
	if [[ -f "docs/specs/${task}.features.json" ]] && command -v node >/dev/null 2>&1; then
		if node --input-type=module -e '
import { pathToFileURL } from "node:url";
const { isParallelContract } = await import(pathToFileURL(process.argv[1]).href);
process.exit(isParallelContract(process.argv[2]) ? 0 : 1);
' "$(to_native_path "${harness_scripts}/json-file.mjs")" "$(to_native_path "docs/specs/${task}.features.json")"; then
			parallel_retry=1
		fi
	fi
	if [[ "$parallel_retry" -eq 1 && -n "$resume_from" ]]; then
		echo "RETRY: harness exited ${final_status}; resuming parallel run from ${resume_from}"
	else
		echo "RETRY: harness exited ${final_status}; starting one automatic retry on a new worktree"
	fi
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
				let features = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
				if (features && Array.isArray(features.features)) features = features.features;
				const ids = features.filter((feature) => feature.passes !== true).map((feature) => feature.id);
				process.stdout.write(ids.length ? ids.join(" ") : "none");
			' "$(to_native_path "${final_worktree}/docs/specs/${task}.features.json")"
		)"
	fi
fi
if [[ -n "$final_worktree" && -f "${final_worktree}/docs/specs/${task}.state.md" ]]; then
	eval_fails="$(grep -E '^EVAL (FAIL|TIMEOUT) ' "${final_worktree}/docs/specs/${task}.state.md" || true)"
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

if [[ -n "$final_worktree" && -f "${final_worktree}/docs/specs/${task}.harness-log.jsonl" ]] && command -v node >/dev/null 2>&1; then
	log_module="$(
		node -e 'const { pathToFileURL } = require("node:url"); process.stdout.write(pathToFileURL(process.argv[1]).href);' \
			"$(to_native_path "${harness_scripts}/harness-log.mjs")"
	)"
	node --input-type=module -e "
		import { readLog, summarize, printSummary } from '${log_module}';
		const path = process.argv[1];
		printSummary(summarize(readLog(path), 0), path);
	" "$(to_native_path "${final_worktree}/docs/specs/${task}.harness-log.jsonl")"
fi

if [[ "$final_status" -eq 1 ]]; then
	error_line="$(printf '%s\n' "$final_output" | grep '^ERROR:' | tail -n 1 || true)"
	if [[ -n "$error_line" ]]; then
		echo "$error_line"
	fi
fi

if [[ "$final_status" -eq 4 ]]; then
	echo "STOPPED: time budget"
fi

exit "$final_status"
