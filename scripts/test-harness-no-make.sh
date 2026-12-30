#!/usr/bin/env bash
# Run the installed-copy no-LLM demo with PATH stripped of make.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/test-harness-no-make.XXXXXX")"
cleanup() {
	rm -rf "$TMP"
}
trap cleanup EXIT

BIN="${TMP}/bin"
REPO_DIR="${TMP}/project"
mkdir -p "$BIN" "$REPO_DIR"

link_tool() {
	local name="$1"
	local src
	src="$(command -v "$name" || true)"
	if [[ -z "$src" ]]; then
		echo "ERROR: required tool not found: $name"
		exit 1
	fi
	ln -s "$src" "${BIN}/${name}"
}

for tool in node git bash sh env cat mkdir rm cp mv ls dirname basename mktemp date grep awk sed chmod uname touch; do
	link_tool "$tool"
done

cat >"${BIN}/claude" <<'EOF'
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
chmod +x "${BIN}/claude"

if PATH="$BIN" command -v make >/dev/null 2>&1; then
	echo "ERROR: stripped PATH still finds make"
	exit 1
fi

git -C "$REPO_DIR" init -b main >/dev/null
git -C "$REPO_DIR" config user.name "Harness No Make"
git -C "$REPO_DIR" config user.email "harness-no-make@example.com"
git -C "$REPO_DIR" config commit.gpgsign false

bash "$REPO/scripts/install.sh" --dest antigravity --project --target "$REPO_DIR" --skills harness
SKILL_DIR="${REPO_DIR}/.agents/skills/harness"

if [[ ! -f "${SKILL_DIR}/scripts/test-harness.sh" ]]; then
	echo "ERROR: installed skill is missing scripts/test-harness.sh"
	exit 1
fi
if [[ -f "${SKILL_DIR}/scripts/fixtures/todo/Makefile" ]]; then
	echo "ERROR: todo fixture still ships a Makefile"
	exit 1
fi
if [[ ! -f "${SKILL_DIR}/scripts/fixtures/todo/verify.mjs" ]]; then
	echo "ERROR: todo fixture is missing verify.mjs"
	exit 1
fi

set +e
suite_out="$(
	cd "$REPO_DIR"
	PATH="$BIN" bash "${SKILL_DIR}/scripts/test-harness.sh"
)"
suite_status=$?
set -e

if [[ "$suite_status" -ne 0 ]]; then
	echo "ERROR: installed test-harness.sh without make exited ${suite_status}"
	echo "$suite_out"
	exit 1
fi

# Fresh clone of the fixture, then run the installed harness directly so
# the assertion can see the DONE line.
DEMO_DIR="${TMP}/demo"
mkdir -p "$DEMO_DIR"
git -C "$DEMO_DIR" init -b main >/dev/null
git -C "$DEMO_DIR" config user.name "Harness No Make"
git -C "$DEMO_DIR" config user.email "harness-no-make@example.com"
git -C "$DEMO_DIR" config commit.gpgsign false
cp -R "${SKILL_DIR}/scripts/fixtures/todo/." "$DEMO_DIR/"
git -C "$DEMO_DIR" add .
git -C "$DEMO_DIR" commit -m "todo fixture" >/dev/null

set +e
output="$(
	cd "$DEMO_DIR"
	PATH="$BIN" \
		TASK=todo \
		AGENT_CMD="node ${SKILL_DIR}/scripts/fixtures/fake-generator.mjs" \
		EVAL_CMD="node ${SKILL_DIR}/scripts/fixtures/fake-evaluator.mjs" \
		HARNESS_AGENT=claude \
		MAX_LOOPS=6 \
		bash "${SKILL_DIR}/scripts/harness.sh" todo --agent claude
)"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
	echo "ERROR: installed demo without make exited ${status}"
	echo "$output"
	exit 1
fi
if ! grep -q "DONE" <<<"$output"; then
	echo "ERROR: installed demo without make did not print DONE"
	echo "$output"
	exit 1
fi
if grep -q "exited null" <<<"$output"; then
	echo "ERROR: demo reported a null exit instead of command not found"
	echo "$output"
	exit 1
fi

echo "OK: installed harness demo passed without make"
