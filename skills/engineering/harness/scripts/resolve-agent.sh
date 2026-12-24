# Resolve which agent CLI the harness should spawn.
# Source this file. Sets RESOLVED_AGENT and AGENT_SOURCE.
# Markers used:
#   CLAUDECODE=1  official Claude Code subprocess marker
# Codex and Antigravity parent-session markers are not used: official docs
# do not publish a stable detect-the-host variable for those CLIs.

harness_agent_cli_name() {
	local cmd="$1"
	local first
	first="$(printf '%s' "$cmd" | awk '{ print $1 }')"
	first="${first##*/}"
	first="${first%.exe}"
	case "$first" in
		agy|claude|codex) printf '%s' "$first" ;;
		*) printf '' ;;
	esac
}

resolve_harness_agent() {
	local flag_agent="${1:-}"
	RESOLVED_AGENT=""
	AGENT_SOURCE=""

	if [[ -n "$flag_agent" ]]; then
		RESOLVED_AGENT="$flag_agent"
		AGENT_SOURCE="--agent"
	elif [[ -n "${HARNESS_AGENT:-}" ]]; then
		RESOLVED_AGENT="$HARNESS_AGENT"
		AGENT_SOURCE="HARNESS_AGENT"
	elif [[ "${CLAUDECODE:-}" == "1" ]]; then
		RESOLVED_AGENT="claude"
		AGENT_SOURCE="CLAUDECODE"
	else
		echo "ERROR: cannot resolve agent CLI; pass --agent agy|claude|codex (or set HARNESS_AGENT)"
		echo "Antigravity -> --agent agy; Claude Code -> --agent claude; Codex -> --agent codex."
		echo "Cursor has no supported headless CLI in this harness; ask the user which agent to use."
		return 1
	fi

	case "$RESOLVED_AGENT" in
		agy|claude|codex) ;;
		*)
			echo "ERROR: agent must be agy, claude, or codex"
			return 1
			;;
	esac
	return 0
}

check_agent_mismatch() {
	local allow_mixed="${1:-0}"
	local agent_cli eval_cli
	agent_cli="$(harness_agent_cli_name "${AGENT_CMD:-}")"
	eval_cli="$(harness_agent_cli_name "${EVAL_CMD:-}")"
	if [[ "$allow_mixed" == "1" ]]; then
		return 0
	fi
	if [[ -n "$agent_cli" && "$agent_cli" != "$RESOLVED_AGENT" ]]; then
		echo "ERROR: resolved agent is ${RESOLVED_AGENT} but AGENT_CMD starts with ${agent_cli}"
		return 1
	fi
	if [[ -n "$eval_cli" && "$eval_cli" != "$RESOLVED_AGENT" ]]; then
		echo "ERROR: resolved agent is ${RESOLVED_AGENT} but EVAL_CMD starts with ${eval_cli}"
		return 1
	fi
	return 0
}

check_agent_cli_ready() {
	local cli="$1"
	local hint
	case "$cli" in
		agy) hint="Install Antigravity CLI and run interactive agy once to cache credentials." ;;
		claude) hint="Install Claude Code and sign in so claude --version works." ;;
		codex) hint="Install Codex CLI and run codex login." ;;
		*) hint="Install the resolved agent CLI." ;;
	esac
	if ! command -v "$cli" >/dev/null 2>&1; then
		echo "ERROR: ${cli} is not on PATH. ${hint}"
		return 1
	fi
	if ! "$cli" --version >/dev/null 2>&1; then
		echo "ERROR: ${cli} --version failed. ${hint}"
		return 1
	fi
	return 0
}

print_resolved_agent() {
	echo "agent: ${RESOLVED_AGENT} (source: ${AGENT_SOURCE})"
}
