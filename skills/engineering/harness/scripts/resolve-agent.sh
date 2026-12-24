# Resolve which agent CLI the harness should spawn.
# Source this file. Sets RESOLVED_AGENT and AGENT_SOURCE.
#
# Markers (fallback only; skills always pass --agent):
#   CLAUDECODE=1                     official Claude Code marker; the IDE
#                                    extension also sets it in its terminal
#   CODEX_THREAD_ID                  Codex shell tool env (openai/codex #19937)
#   ANTIGRAVITY_CONVERSATION_ID      third-party observation, not official docs
# Cursor markers are not used.
# If more than one marker is present, resolution fails and asks for --agent.

cursor_cli_bin() {
	if command -v cursor-agent >/dev/null 2>&1; then
		printf 'cursor-agent'
	elif command -v agent >/dev/null 2>&1; then
		printf 'agent'
	else
		printf 'cursor-agent'
	fi
}

harness_agent_cli_name() {
	local cmd="$1"
	local token base
	# shellcheck disable=SC2206
	local parts=($cmd)
	local i=0
	while [[ $i -lt ${#parts[@]} ]]; do
		token="${parts[$i]}"
		if [[ "$token" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
			i=$((i + 1))
			continue
		fi
		if [[ "$token" == "env" ]]; then
			i=$((i + 1))
			while [[ $i -lt ${#parts[@]} && ( "${parts[$i]}" == -* || "${parts[$i]}" =~ = ) ]]; do
				i=$((i + 1))
			done
			continue
		fi
		base="${token##*/}"
		base="${base%.exe}"
		base="${base%.cmd}"
		case "$base" in
			agy|claude|codex) printf '%s' "$base"; return 0 ;;
			cursor-agent|agent) printf 'cursor'; return 0 ;;
			bash|sh|npx|command) printf 'WRAPPER:%s' "$base"; return 0 ;;
			*) printf ''; return 0 ;;
		esac
	done
	printf ''
}

resolve_harness_agent() {
	local flag_agent="${1:-}"
	local markers=()
	RESOLVED_AGENT=""
	AGENT_SOURCE=""

	if [[ -n "$flag_agent" ]]; then
		RESOLVED_AGENT="$flag_agent"
		AGENT_SOURCE="--agent"
	elif [[ -n "${HARNESS_AGENT:-}" ]]; then
		RESOLVED_AGENT="$HARNESS_AGENT"
		AGENT_SOURCE="HARNESS_AGENT"
	else
		[[ "${CLAUDECODE:-}" == "1" ]] && markers+=("claude")
		[[ -n "${CODEX_THREAD_ID:-}" ]] && markers+=("codex")
		[[ -n "${ANTIGRAVITY_CONVERSATION_ID:-}" ]] && markers+=("agy")
		if [[ ${#markers[@]} -gt 1 ]]; then
			echo "ERROR: more than one agent marker is set (${markers[*]}); pass --agent agy|claude|codex|cursor"
			return 1
		fi
		if [[ ${#markers[@]} -eq 1 ]]; then
			RESOLVED_AGENT="${markers[0]}"
			case "$RESOLVED_AGENT" in
				claude) AGENT_SOURCE="CLAUDECODE" ;;
				codex) AGENT_SOURCE="CODEX_THREAD_ID" ;;
				agy) AGENT_SOURCE="ANTIGRAVITY_CONVERSATION_ID" ;;
			esac
		else
			echo "ERROR: cannot resolve agent CLI; pass --agent agy|claude|codex|cursor (or set HARNESS_AGENT)"
			echo "Antigravity -> --agent agy; Claude Code -> --agent claude; Codex -> --agent codex; Cursor -> --agent cursor."
			return 1
		fi
	fi

	case "$RESOLVED_AGENT" in
		agy|claude|codex|cursor) ;;
		*)
			echo "ERROR: agent must be agy, claude, codex, or cursor"
			return 1
			;;
	esac
	return 0
}

check_agent_mismatch() {
	local allow_mixed="${1:-0}"
	local agent_cli eval_cli
	GENERATOR_AGENT="$RESOLVED_AGENT"
	EVALUATOR_AGENT="$RESOLVED_AGENT"
	agent_cli="$(harness_agent_cli_name "${AGENT_CMD:-}")"
	eval_cli="$(harness_agent_cli_name "${EVAL_CMD:-}")"
	if [[ "$agent_cli" == cursor ]]; then GENERATOR_AGENT="cursor"; fi
	if [[ "$eval_cli" == cursor ]]; then EVALUATOR_AGENT="cursor"; fi
	if [[ "$agent_cli" == agy || "$agent_cli" == claude || "$agent_cli" == codex ]]; then
		GENERATOR_AGENT="$agent_cli"
	fi
	if [[ "$eval_cli" == agy || "$eval_cli" == claude || "$eval_cli" == codex ]]; then
		EVALUATOR_AGENT="$eval_cli"
	fi
	if [[ "$allow_mixed" == "1" ]]; then
		return 0
	fi
	if [[ "$agent_cli" == WRAPPER:* ]]; then
		echo "ERROR: AGENT_CMD uses wrapper ${agent_cli#WRAPPER:}; call the agent CLI directly or pass --allow-mixed-agents"
		return 1
	fi
	if [[ "$eval_cli" == WRAPPER:* ]]; then
		echo "ERROR: EVAL_CMD uses wrapper ${eval_cli#WRAPPER:}; call the agent CLI directly or pass --allow-mixed-agents"
		return 1
	fi
	if [[ -n "$agent_cli" && "$agent_cli" != "$RESOLVED_AGENT" ]]; then
		echo "ERROR: resolved agent is ${RESOLVED_AGENT} but AGENT_CMD uses ${agent_cli}. Remove AGENT_CMD/EVAL_CMD from .harness.env or pass --allow-mixed-agents"
		return 1
	fi
	if [[ -n "$eval_cli" && "$eval_cli" != "$RESOLVED_AGENT" ]]; then
		echo "ERROR: resolved agent is ${RESOLVED_AGENT} but EVAL_CMD uses ${eval_cli}. Remove AGENT_CMD/EVAL_CMD from .harness.env or pass --allow-mixed-agents"
		return 1
	fi
	return 0
}

check_one_cli_ready() {
	local cli="$1"
	local bin="$cli"
	local hint
	case "$cli" in
		agy) hint="Install Antigravity CLI and run interactive agy once to cache credentials." ;;
		claude) hint="Install Claude Code and run claude auth login." ;;
		codex) hint="Install Codex CLI and run codex login." ;;
		cursor)
			bin="$(cursor_cli_bin)"
			hint="Install Cursor CLI and run cursor-agent login."
			;;
		*) hint="Install the resolved agent CLI." ;;
	esac
	if ! command -v "$bin" >/dev/null 2>&1; then
		echo "ERROR: ${bin} is not on PATH. ${hint}"
		return 1
	fi
	if ! "$bin" --version >/dev/null 2>&1; then
		echo "ERROR: ${bin} --version failed. ${hint}"
		return 1
	fi
	case "$cli" in
		claude)
			if ! claude auth status >/dev/null 2>&1; then
				echo "ERROR: claude auth status failed; not logged in. ${hint}"
				return 1
			fi
			;;
		codex)
			if ! codex login status >/dev/null 2>&1; then
				echo "ERROR: codex login status failed; not logged in. ${hint}"
				return 1
			fi
			;;
		cursor)
			# Official docs describe `cursor-agent status` but do not publish its exit code.
			"$bin" status >/dev/null 2>&1 || echo "WARN: ${bin} status did not confirm login; treating status as informational"
			;;
		agy)
			echo "auth: unverified"
			;;
	esac
	return 0
}

check_agent_cli_ready() {
	local allow_mixed="${1:-0}"
	check_one_cli_ready "$RESOLVED_AGENT" || return 1
	if [[ "$allow_mixed" == "1" ]]; then
		if [[ -n "${GENERATOR_AGENT:-}" && "$GENERATOR_AGENT" != "$RESOLVED_AGENT" ]]; then
			check_one_cli_ready "$GENERATOR_AGENT" || return 1
		fi
		if [[ -n "${EVALUATOR_AGENT:-}" && "$EVALUATOR_AGENT" != "$RESOLVED_AGENT" && "$EVALUATOR_AGENT" != "${GENERATOR_AGENT:-}" ]]; then
			check_one_cli_ready "$EVALUATOR_AGENT" || return 1
		fi
	fi
	return 0
}

print_resolved_agent() {
	echo "agent: ${RESOLVED_AGENT} (source: ${AGENT_SOURCE})"
}
