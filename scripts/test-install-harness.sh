#!/usr/bin/env bash
# After a project skill install, /harness must run from the installed
# skill files alone. Also covers vendoring with install-into-project.sh.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
SKILL_SRC="${REPO}/skills/engineering/harness"
FIXTURE_DIR="${SKILL_SRC}/scripts/fixtures/todo"

TMP="$(mktemp -d "${TMPDIR:-/tmp}/test-install-harness.XXXXXX")"
mkdir -p "${TMP}/cli-shims"
cat >"${TMP}/cli-shims/claude" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "--version" ]]; then
	echo "claude shim"
	exit 0
fi
if [[ "${1:-}" == "auth" && "${2:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
exit 1
EOF
chmod +x "${TMP}/cli-shims/claude"
PATH="${TMP}/cli-shims:$PATH"
cleanup() {
	rm -rf "$TMP"
}
trap cleanup EXIT

init_repo() {
	local dir="$1"
	mkdir -p "$dir"
	git -C "$dir" init -b main >/dev/null
	git -C "$dir" config user.name "Harness Install Test"
	git -C "$dir" config user.email "harness-install-test@example.com"
	git -C "$dir" config commit.gpgsign false
}

copy_todo_fixture() {
	local dir="$1"
	cp -R "${FIXTURE_DIR}/." "$dir/"
	git -C "$dir" add .
	git -C "$dir" commit -m "todo fixture" >/dev/null
}

assert_installed_runtime() {
	local skill_dir="$1"
	local name
	for name in harness.sh ralph-loop.mjs evaluate-feature.mjs verify-contract.mjs \
		run-with-timeout.mjs harness-log.mjs harness-prompt.mjs setup-worktree.mjs ui-check.mjs \
		run-in-worktree.sh worktree-helper.sh resolve-agent.sh \
		path-normalize.mjs path-normalize.sh permission-denial.mjs \
		cleanup-worktrees.mjs harness-git-gate.mjs \
		write-agy-settings.mjs install-into-project.sh; do
		if [[ ! -f "${skill_dir}/scripts/${name}" ]]; then
			echo "ERROR: installed skill is missing scripts/${name}"
			exit 1
		fi
	done
	if [[ ! -f "${skill_dir}/prompts/evaluator.md" ]]; then
		echo "ERROR: installed skill is missing prompts/evaluator.md"
		exit 1
	fi
	if [[ ! -f "${skill_dir}/prompts/evaluator-ui.md" ]]; then
		echo "ERROR: installed skill is missing prompts/evaluator-ui.md"
		exit 1
	fi
}

run_installed_demo() {
	local repo_dir="$1"
	local skill_dir="$2"
	local generator="${skill_dir}/scripts/fixtures/fake-generator.mjs"
	local evaluator="${skill_dir}/scripts/fixtures/fake-evaluator.mjs"
	local output status

	if [[ ! -f "$generator" || ! -f "$evaluator" ]]; then
		echo "ERROR: installed skill is missing demo fixtures"
		exit 1
	fi

	set +e
	output="$(
		cd "$repo_dir"
		TASK=todo \
			AGENT_CMD="node ${generator}" \
			EVAL_CMD="node ${evaluator}" \
			HARNESS_AGENT=claude \
			MAX_LOOPS=6 \
			bash "${skill_dir}/scripts/harness.sh" todo --agent claude
	)"
	status=$?
	set -e

	if [[ "$status" -ne 0 ]]; then
		echo "ERROR: installed harness demo exited ${status}"
		echo "$output"
		exit 1
	fi
	if ! grep -q "DONE" <<<"$output"; then
		echo "ERROR: installed harness demo did not print DONE"
		echo "$output"
		exit 1
	fi
}

# --- Antigravity project install ---
AGY_REPO="${TMP}/agy-project"
init_repo "$AGY_REPO"
bash "$REPO/scripts/install.sh" --dest antigravity --project --target "$AGY_REPO" --skills harness
AGY_SKILL="${AGY_REPO}/.agents/skills/harness"
assert_installed_runtime "$AGY_SKILL"
copy_todo_fixture "$AGY_REPO"
run_installed_demo "$AGY_REPO" "$AGY_SKILL"

# --- Cursor project install ---
CURSOR_REPO="${TMP}/cursor-project"
init_repo "$CURSOR_REPO"
bash "$REPO/scripts/install.sh" --dest cursor --target "$CURSOR_REPO" --skills harness
CURSOR_SKILL="${CURSOR_REPO}/.cursor/skills/harness"
assert_installed_runtime "$CURSOR_SKILL"
copy_todo_fixture "$CURSOR_REPO"
run_installed_demo "$CURSOR_REPO" "$CURSOR_SKILL"

# --- install-into-project.sh ---
VENDOR_REPO="${TMP}/vendor-project"
init_repo "$VENDOR_REPO"
bash "$REPO/scripts/install.sh" --dest cursor --target "$VENDOR_REPO" --skills harness
VENDOR_SKILL="${VENDOR_REPO}/.cursor/skills/harness"
assert_installed_runtime "$VENDOR_SKILL"

vendor_out="$(bash "${VENDOR_SKILL}/scripts/install-into-project.sh" --target "$VENDOR_REPO")"
if ! grep -q "copied ${VENDOR_REPO}/scripts/harness/harness.sh" <<<"$vendor_out"; then
	echo "ERROR: install-into-project.sh did not print the copied harness.sh path"
	echo "$vendor_out"
	exit 1
fi
if [[ ! -f "${VENDOR_REPO}/scripts/harness/worktree-helper.sh" ]]; then
	echo "ERROR: vendored worktree-helper.sh is missing"
	exit 1
fi

vendor_again="$(bash "${VENDOR_SKILL}/scripts/install-into-project.sh" --target "$VENDOR_REPO")"
if ! grep -q "unchanged ${VENDOR_REPO}/scripts/harness/harness.sh" <<<"$vendor_again"; then
	echo "ERROR: second install-into-project.sh run was not idempotent"
	echo "$vendor_again"
	exit 1
fi

printf '\n# local edit\n' >> "${VENDOR_REPO}/scripts/harness/harness.sh"
set +e
refuse_out="$(bash "${VENDOR_SKILL}/scripts/install-into-project.sh" --target "$VENDOR_REPO" 2>&1)"
refuse_status=$?
set -e
if [[ "$refuse_status" -eq 0 ]]; then
	echo "ERROR: install-into-project.sh overwrote a modified file without --force"
	echo "$refuse_out"
	exit 1
fi
if ! grep -q "refusing to overwrite modified file" <<<"$refuse_out"; then
	echo "ERROR: install-into-project.sh did not refuse the modified file"
	echo "$refuse_out"
	exit 1
fi

force_out="$(bash "${VENDOR_SKILL}/scripts/install-into-project.sh" --target "$VENDOR_REPO" --force)"
if ! grep -q "overwrote ${VENDOR_REPO}/scripts/harness/harness.sh" <<<"$force_out"; then
	echo "ERROR: --force did not overwrite the modified harness.sh"
	echo "$force_out"
	exit 1
fi
if ! cmp -s "${VENDOR_SKILL}/scripts/harness.sh" "${VENDOR_REPO}/scripts/harness/harness.sh"; then
	echo "ERROR: --force did not restore the skill copy of harness.sh"
	exit 1
fi

copy_todo_fixture "$VENDOR_REPO"
set +e
vendor_demo="$(
	cd "$VENDOR_REPO"
	TASK=todo \
		AGENT_CMD="node ${VENDOR_SKILL}/scripts/fixtures/fake-generator.mjs" \
		EVAL_CMD="node ${VENDOR_SKILL}/scripts/fixtures/fake-evaluator.mjs" \
		HARNESS_AGENT=claude \
		MAX_LOOPS=6 \
		bash scripts/harness/harness.sh todo --agent claude
)"
vendor_status=$?
set -e
if [[ "$vendor_status" -ne 0 ]] || ! grep -q "DONE" <<<"$vendor_demo"; then
	echo "ERROR: vendored harness demo failed"
	echo "$vendor_demo"
	exit 1
fi

# Repo-local wrapper still reaches the skill copy.
set +e
shim_out="$(bash "$REPO/scripts/harness/harness.sh" 2>&1)"
shim_status=$?
set -e
if [[ "$shim_status" -eq 0 ]] || ! grep -q "TASK is required" <<<"$shim_out"; then
	echo "ERROR: scripts/harness/harness.sh wrapper did not call the skill copy"
	echo "$shim_out"
	exit 1
fi

echo "OK: harness install routes and vendoring passed"
