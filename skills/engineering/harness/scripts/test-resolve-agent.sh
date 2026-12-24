#!/usr/bin/env bash
# Resolution order, mismatch, allow-mixed, and missing CLI checks.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
helper_root="$(cd "${script_dir}/../../l-harness/scripts" && pwd)"
fixture_dir="${script_dir}/fixtures/todo"
temp_root="$(mktemp -d "${TMPDIR:-/tmp}/resolve-agent.XXXXXX")"
cleanup() {
  rm -rf "$temp_root"
}
trap cleanup EXIT

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

shims="${temp_root}/shims"
mkdir -p "$shims"
for cli in claude codex agy; do
  cat >"${shims}/${cli}" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "--version" ]]; then
  echo "shim"
  exit 0
fi
exit 1
EOF
  chmod +x "${shims}/${cli}"
done

repo="${temp_root}/repo"
mkdir -p "$repo"
cp -R "${fixture_dir}/." "$repo/"
git -C "$repo" init -b main >/dev/null
git -C "$repo" config user.name "Resolve Agent"
git -C "$repo" config user.email "resolve-agent@example.com"
git -C "$repo" config commit.gpgsign false
git -C "$repo" add .
git -C "$repo" commit -m "fixture" >/dev/null

generator="${script_dir}/fixtures/fake-generator.mjs"
evaluator="${script_dir}/fixtures/fake-evaluator.mjs"
helper="${helper_root}/run-l-harness.sh"

write_env() {
  cat >"${repo}/.harness.env" <<EOF
AGENT_CMD=node ${generator}
EVAL_CMD=node ${evaluator}
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=1
MAX_STUCK=1
$1
EOF
}

# explicit --agent beats HARNESS_AGENT
write_env "HARNESS_AGENT=codex"
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" bash "$helper" --doctor todo --agent agy
)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: agy (source: --agent)" <<<"$out"; then
  fail "--agent should beat HARNESS_AGENT"$'\n'"$out"
fi

# HARNESS_AGENT beats CLAUDECODE
write_env "HARNESS_AGENT=codex"
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" CLAUDECODE=1 bash "$helper" --doctor todo
)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: codex (source: HARNESS_AGENT)" <<<"$out"; then
  fail "HARNESS_AGENT should beat CLAUDECODE"$'\n'"$out"
fi

# CLAUDECODE auto-detect
write_env ""
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" CLAUDECODE=1 bash "$helper" --doctor todo
)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: claude (source: CLAUDECODE)" <<<"$out"; then
  fail "CLAUDECODE should resolve claude"$'\n'"$out"
fi

# missing resolution
write_env ""
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" CLAUDECODE= bash "$helper" todo 2>&1
)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "pass --agent" <<<"$out"; then
  fail "missing agent should fail fast"$'\n'"$out"
fi

# mismatch
write_env "HARNESS_AGENT=agy"
printf 'AGENT_CMD=codex exec dummy\n' >>"${repo}/.harness.env"
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" bash "$helper" todo 2>&1
)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "AGENT_CMD starts with codex" <<<"$out"; then
  fail "mismatch should exit 1"$'\n'"$out"
fi

# allow mixed
set +e
out="$(
  cd "$repo"
  PATH="${shims}:$PATH" bash "$helper" todo --allow-mixed-agents 2>&1
)"
status=$?
set -e
if grep -q "AGENT_CMD starts with codex" <<<"$out"; then
  fail "--allow-mixed-agents should skip the mismatch error"$'\n'"$out"
fi

# missing CLI
write_env "HARNESS_AGENT=agy"
no_agy="${temp_root}/no-agy"
mkdir -p "$no_agy"
ln -s "${shims}/claude" "${no_agy}/claude"
ln -s "${shims}/codex" "${no_agy}/codex"
set +e
out="$(
  cd "$repo"
  PATH="${no_agy}:/usr/bin:/bin" bash "$helper" todo --agent agy 2>&1
)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "agy is not on PATH" <<<"$out"; then
  fail "missing CLI should fail fast"$'\n'"$out"
fi

echo "OK: agent resolution tests passed"
