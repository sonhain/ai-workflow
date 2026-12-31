#!/usr/bin/env bash
# Autonomous harness entrypoint. Never merges to main and never deletes the worktree.
# Locates sibling scripts from this file's path. Operates on TARGET_DIR or the
# current git toplevel.

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
skill_dir="$(cd "${script_dir}/.." && pwd)"
# shellcheck source=path-normalize.sh
source "${script_dir}/path-normalize.sh"

if [[ -n "${TARGET_DIR:-}" ]]; then
  if ! repo_root="$(cd "$TARGET_DIR" && git rev-parse --show-toplevel 2>/dev/null)"; then
    echo "ERROR: not a git repository"
    exit 1
  fi
else
  if ! repo_root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
    echo "ERROR: not a git repository"
    exit 1
  fi
fi

cd "$repo_root"

# shellcheck source=resolve-agent.sh
source "${script_dir}/resolve-agent.sh"

flag_agent=""
allow_mixed=0
diagram_mode=0
task=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --agent)
      [[ $# -ge 2 ]] || { echo "ERROR: --agent requires agy, claude, codex, or cursor"; exit 1; }
      flag_agent="$2"
      shift 2
      ;;
    --allow-mixed-agents)
      allow_mixed=1
      shift
      ;;
    --diagram)
      diagram_mode=1
      shift
      ;;
    --)
      shift
      break
      ;;
    -*)
      echo "ERROR: unknown option: $1"
      exit 1
      ;;
    *)
      if [[ -n "$task" ]]; then
        echo "ERROR: TASK is required (pass as argument or env)"
        exit 1
      fi
      task="$1"
      shift
      ;;
  esac
done

if [[ -z "$task" ]]; then
  task="${TASK:-}"
fi
if [[ -z "$task" ]]; then
  echo "ERROR: TASK is required (pass as argument or env)"
  exit 1
fi

if [[ ! "$task" =~ ^[a-z0-9]+([._-][a-z0-9]+)*$ ]]; then
  echo "ERROR: TASK must be a lowercase slug (letters, digits, '.', '_' or '-')"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is not available"
  exit 1
fi

features="docs/specs/${task}.features.json"
state="docs/specs/${task}.state.md"

if [[ ! -f "$features" ]]; then
  echo "ERROR: missing ${features}"
  exit 1
fi

if [[ "$diagram_mode" -eq 1 ]]; then
  if ! node "$(to_native_path "${script_dir}/verify-contract.mjs")" "$(to_native_path "$features")"; then
    echo "ERROR: features contract is invalid"
    exit 1
  fi
  node "$(to_native_path "${script_dir}/diagram.mjs")" "$task" --root "$(to_native_path "$repo_root")"
  exit $?
fi

if [[ ! -f "$state" ]]; then
  echo "ERROR: missing ${state}"
  exit 1
fi

if [[ -n "$(git status --porcelain -- "$features" "$state")" ]]; then
  echo "ERROR: commit ${features} and ${state} before running the harness"
  exit 1
fi

if [[ -z "${AGENT_CMD:-}" ]]; then
  echo "ERROR: AGENT_CMD is required"
  exit 1
fi

if [[ -z "${EVAL_CMD:-}" ]]; then
  echo "ERROR: EVAL_CMD is required"
  exit 1
fi

require_positive() {
  local name="$1"
  local value="$2"
  if [[ -n "$value" && ! "$value" =~ ^[1-9][0-9]*$ ]]; then
    echo "ERROR: ${name} must be a positive integer"
    exit 1
  fi
}

require_positive MAX_LOOPS "${MAX_LOOPS:-}"
require_positive MAX_STUCK "${MAX_STUCK:-}"
require_positive ROUND_TIMEOUT_SEC "${ROUND_TIMEOUT_SEC:-}"
require_positive EVAL_TIMEOUT_SEC "${EVAL_TIMEOUT_SEC:-}"
require_positive MAX_TOTAL_MIN "${MAX_TOTAL_MIN:-}"
require_positive MAX_TOTAL_SEC "${MAX_TOTAL_SEC:-}"
require_positive SETUP_TIMEOUT_SEC "${SETUP_TIMEOUT_SEC:-}"

main_checkout_root() {
  local git_common
  git_common="$(git -C "$repo_root" rev-parse --git-common-dir)"
  # shellcheck source=path-normalize.sh
  source "${script_dir}/path-normalize.sh"
  if ! is_absolute_path "$git_common"; then
    git_common="${repo_root}/${git_common}"
  fi
  prefer_logical_path "$(cd "$(dirname "$git_common")" && pwd)"
}

resolve_skill_dir() {
  local main_root candidate
  main_root="$(main_checkout_root)"
  if [[ -n "${HARNESS_SKILL_DIR:-}" && -f "${HARNESS_SKILL_DIR}/prompts/generator.md" ]]; then
    (cd "$HARNESS_SKILL_DIR" && pwd)
    return 0
  fi
  if [[ -f "${skill_dir}/prompts/generator.md" ]]; then
    printf '%s\n' "$skill_dir"
    return 0
  fi
  for candidate in \
    "${main_root}/.agents/skills/harness" \
    "${main_root}/.cursor/skills/harness" \
    "${main_root}/.claude/skills/harness" \
    "${main_root}/skills/engineering/harness"; do
    if [[ -f "${candidate}/prompts/generator.md" ]]; then
      (cd "$candidate" && pwd)
      return 0
    fi
  done
  return 1
}

if ! resolved_skill="$(resolve_skill_dir)"; then
  echo "ERROR: cannot resolve harness skill directory with prompts/generator.md"
  exit 1
fi
export HARNESS_SKILL_DIR="$resolved_skill"

if [[ "${AGENT_CMD}" == *"--full-auto"* ]]; then
  echo "WARNING: AGENT_CMD contains --full-auto, which Codex no longer supports"
fi
if [[ "${EVAL_CMD}" == *"--full-auto"* ]]; then
  echo "WARNING: EVAL_CMD contains --full-auto, which Codex no longer supports"
fi

if [[ -z "$flag_agent" && -n "${HARNESS_AGENT_SOURCE:-}" && -n "${HARNESS_AGENT:-}" ]]; then
  RESOLVED_AGENT="$HARNESS_AGENT"
  AGENT_SOURCE="$HARNESS_AGENT_SOURCE"
  case "$RESOLVED_AGENT" in
    agy|claude|codex|cursor) ;;
    *)
      echo "ERROR: agent must be agy, claude, codex, or cursor"
      exit 1
      ;;
  esac
elif ! resolve_harness_agent "$flag_agent"; then
  exit 1
fi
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

timestamp="$(date -u +%Y%m%dt%H%M%Sz)"
swarm_task="h-${task}-${timestamp}"
worker="loop"
worktree_path="${repo_root}/.worktrees/${swarm_task}/${worker}"

if [[ "$RESOLVED_AGENT" == "agy" ]]; then
  agy_settings_dir="$(mktemp -d "${TMPDIR:-/tmp}/harness-agy.XXXXXX")"
  node "$(to_native_path "${script_dir}/write-agy-settings.mjs")" \
    "$(to_native_path "${agy_settings_dir}/generator.json")" generator "$(to_native_path "$worktree_path")" >/dev/null
  node "$(to_native_path "${script_dir}/write-agy-settings.mjs")" \
    "$(to_native_path "${agy_settings_dir}/evaluator.json")" evaluator "$(to_native_path "$worktree_path")" >/dev/null
  export HARNESS_AGY_SETTINGS="$(to_native_path "${agy_settings_dir}/generator.json")"
  export HARNESS_AGY_EVAL_SETTINGS="$(to_native_path "${agy_settings_dir}/evaluator.json")"
fi

if ! node "$(to_native_path "${script_dir}/verify-contract.mjs")" "$(to_native_path "$features")"; then
  echo "ERROR: features contract is invalid"
  exit 1
fi

if node --input-type=module -e '
import { pathToFileURL } from "node:url";
const { isParallelContract } = await import(pathToFileURL(process.argv[1]).href);
process.exit(isParallelContract(process.argv[2]) ? 0 : 1);
' "$(to_native_path "${script_dir}/json-file.mjs")" "$(to_native_path "$features")"; then
  export TASK="$task" TARGET_DIR="$repo_root" AGENT_CMD EVAL_CMD
  node "$(to_native_path "${script_dir}/scheduler.mjs")"
  exit $?
fi

start_sha="$(git rev-parse HEAD)"

export TASK="$task"
export AGENT_CMD
export EVAL_CMD

set +e
bash "${script_dir}/run-in-worktree.sh" "$swarm_task" "$worker" -- \
  node "$(to_native_path "${script_dir}/ralph-loop.mjs")"
status=$?
set -e

worktree_path="${repo_root}/.worktrees/${swarm_task}/${worker}"
branch="swarm/${swarm_task}/${worker}"

echo "task: ${task}"
echo "branch: ${branch}"
echo "worktree: ${worktree_path}"
echo "exit: ${status}"

if [[ -d "$worktree_path" ]]; then
  echo "commits:"
  git -C "$worktree_path" log --oneline "${start_sha}..HEAD"
fi

exit "$status"
