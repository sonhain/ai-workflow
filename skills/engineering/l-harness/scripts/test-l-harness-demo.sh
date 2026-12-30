#!/usr/bin/env bash
# Full no-LLM demo through run-l-harness.sh. Asserts exit 0 and the summary table.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
skill_dir="$(cd "${script_dir}/.." && pwd)"
repo_root="$(cd "${skill_dir}/../../.." && pwd)"
harness_scripts="${repo_root}/skills/engineering/harness/scripts"
fixture_dir="${harness_scripts}/fixtures/todo"
helper="${script_dir}/run-l-harness.sh"

temp_root="$(mktemp -d "${TMPDIR:-/tmp}/l-harness-demo.XXXXXX")"
cleanup() {
  rm -rf "$temp_root"
}
trap cleanup EXIT

repo="${temp_root}/todo"
mkdir -p "$repo" "${temp_root}/shims"
cp -R "${fixture_dir}/." "$repo/"
git -C "$repo" init -b main >/dev/null
git -C "$repo" config user.name "L-Harness Demo"
git -C "$repo" config user.email "l-harness-demo@example.com"
git -C "$repo" config commit.gpgsign false
git -C "$repo" add .
git -C "$repo" commit -m "todo fixture" >/dev/null

cat >"${temp_root}/shims/claude" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "--version" ]]; then
  echo "claude shim"
  exit 0
fi
if [[ "${1:-}" == "auth" && "${2:-}" == "status" ]]; then
  echo "logged in"
  exit 0
fi
echo "OK"
exit 0
EOF
chmod +x "${temp_root}/shims/claude"

cat >"${repo}/.harness.env" <<EOF
AGENT_CMD=node ${harness_scripts}/fixtures/fake-generator.mjs
EVAL_CMD=node ${harness_scripts}/fixtures/fake-evaluator.mjs
HARNESS_CHECK_CMD=node verify.mjs
HARNESS_AGENT=claude
MAX_LOOPS=6
MAX_STUCK=2
EOF

set +e
output="$(
  cd "$repo"
  PATH="${temp_root}/shims:$PATH" bash "$helper" todo --agent claude
)"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
  echo "ERROR: demo exited ${status}"
  echo "$output"
  exit 1
fi
if ! grep -q "=== harness summary ===" <<<"$output" && ! grep -q "=== l-harness summary ===" <<<"$output"; then
  echo "ERROR: demo did not print a summary table"
  echo "$output"
  exit 1
fi
if ! grep -q "final exit: 0" <<<"$output"; then
  echo "ERROR: demo summary missing final exit 0"
  echo "$output"
  exit 1
fi

echo "OK: l-harness demo printed the summary table"
