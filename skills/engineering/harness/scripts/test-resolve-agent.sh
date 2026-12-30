#!/usr/bin/env bash
# Agent resolution, mismatch, auth, and --auto checks.
# Uses env -i so host markers cannot leak into the cases.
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

home_dir="${temp_root}/home"
mkdir -p "$home_dir"
tool_path=""
for tool in bash git node mktemp date grep awk sed cat mkdir rm cp mv ls dirname basename chmod uname touch wc tr head tail cut sort uniq env python3; do
  loc="$(command -v "$tool" || true)"
  [[ -n "$loc" ]] || continue
  dir="$(dirname "$loc")"
  case ":$tool_path:" in
    *":$dir:"*) ;;
    *) tool_path="${tool_path:+$tool_path:}$dir" ;;
  esac
done
tool_path="${tool_path}:/usr/bin:/bin"

write_shim() {
  local dir="$1"
  local name="$2"
  mkdir -p "$dir"
  cat >"${dir}/${name}" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "--version" ]]; then
  echo "shim"
  exit 0
fi
if [[ "${1:-}" == "auth" && "${2:-}" == "status" ]]; then
  if [[ "${SHIM_LOGGED_OUT:-}" == "1" ]]; then
    echo "not logged in"
    exit 1
  fi
  echo "logged in"
  exit 0
fi
if [[ "${1:-}" == "login" && "${2:-}" == "status" ]]; then
  if [[ "${SHIM_LOGGED_OUT:-}" == "1" ]]; then
    echo "Not logged in"
    exit 1
  fi
  echo "logged in"
  exit 0
fi
if [[ "${1:-}" == "status" ]]; then
  echo "logged in"
  exit 0
fi
if printf '%s' "$*" | grep -q 'Run git --version'; then
  echo '{"response":"git version 2.45.0"}'
  exit 0
fi
echo "OK"
exit 0
EOF
  chmod +x "${dir}/${name}"
}

shims="${temp_root}/shims"
for cli in claude codex agy cursor-agent agent; do
  write_shim "$shims" "$cli"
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

clean_run() {
  local path="$1"
  shift
  local extra=()
  [[ -n "${SYSTEMROOT:-}" ]] && extra+=(SYSTEMROOT="$SYSTEMROOT")
  [[ -n "${WINDIR:-}" ]] && extra+=(WINDIR="$WINDIR")
  env -i PATH="$path" HOME="$home_dir" USER=harness LANG=C "${extra[@]}" "$@"
}

worktree_count() {
  if [[ -d "${repo}/.worktrees" ]]; then
    find "${repo}/.worktrees" -mindepth 1 -maxdepth 1 | wc -l | tr -d ' '
  else
    echo 0
  fi
}

# explicit --agent beats HARNESS_AGENT
write_env "HARNESS_AGENT=codex"
set +e
out="$(
  cd "$repo"
  clean_run "${shims}:${tool_path}" bash "$helper" --doctor todo --agent agy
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
  clean_run "${shims}:${tool_path}" CLAUDECODE=1 bash "$helper" --doctor todo
)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: codex (source: HARNESS_AGENT)" <<<"$out"; then
  fail "HARNESS_AGENT should beat CLAUDECODE"$'\n'"$out"
fi

# each marker source
write_env ""
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" CLAUDECODE=1 bash "$helper" --doctor todo)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: claude (source: CLAUDECODE)" <<<"$out"; then
  fail "CLAUDECODE should resolve claude"$'\n'"$out"
fi

set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" CODEX_THREAD_ID=thread-1 bash "$helper" --doctor todo)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: codex (source: CODEX_THREAD_ID)" <<<"$out"; then
  fail "CODEX_THREAD_ID should resolve codex"$'\n'"$out"
fi

set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" ANTIGRAVITY_CONVERSATION_ID=conv-1 bash "$helper" --doctor todo)"
status=$?
set -e
if [[ "$status" -ne 0 ]] || ! grep -q "agent: agy (source: ANTIGRAVITY_CONVERSATION_ID)" <<<"$out"; then
  fail "ANTIGRAVITY_CONVERSATION_ID should resolve agy"$'\n'"$out"
fi

# no marker
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "pass --agent" <<<"$out"; then
  fail "missing agent should fail fast"$'\n'"$out"
fi
if [[ "$(worktree_count)" -ne 0 ]]; then
  fail "missing agent must not create a worktree"$'\n'"$out"
fi

# two markers
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" CLAUDECODE=1 CODEX_THREAD_ID=thread-1 bash "$helper" todo 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "more than one agent marker" <<<"$out"; then
  fail "two markers should ask for --agent"$'\n'"$out"
fi

# invalid agent
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo --agent nope 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "agent must be" <<<"$out"; then
  fail "invalid agent should fail"$'\n'"$out"
fi

# mismatch AGENT_CMD, including env prefix and Windows suffix
write_env "HARNESS_AGENT=agy"
printf 'AGENT_CMD=FOO=1 codex exec dummy\n' >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "Remove AGENT_CMD/EVAL_CMD" <<<"$out"; then
  fail "AGENT_CMD mismatch should be actionable"$'\n'"$out"
fi
if [[ "$(worktree_count)" -ne 0 ]]; then
  fail "mismatch must not create a worktree"$'\n'"$out"
fi

write_env "HARNESS_AGENT=agy"
printf 'EVAL_CMD=env codex.exe exec dummy\n' >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "EVAL_CMD uses codex" <<<"$out"; then
  fail "EVAL_CMD mismatch should fail"$'\n'"$out"
fi

write_env "HARNESS_AGENT=claude"
printf 'AGENT_CMD=bash -c "codex exec dummy"\n' >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "wrapper bash" <<<"$out"; then
  fail "unknown wrapper should fail"$'\n'"$out"
fi

# allow mixed
write_env "HARNESS_AGENT=agy"
printf 'AGENT_CMD=codex exec dummy\n' >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" --doctor todo --allow-mixed-agents 2>&1)"
status=$?
set -e
if grep -q "Remove AGENT_CMD/EVAL_CMD" <<<"$out"; then
  fail "--allow-mixed-agents should skip the mismatch error"$'\n'"$out"
fi

# missing CLI
write_env "HARNESS_AGENT=agy"
no_agy="${temp_root}/no-agy"
mkdir -p "$no_agy"
ln -s "${shims}/claude" "${no_agy}/claude"
ln -s "${shims}/codex" "${no_agy}/codex"
set +e
out="$(cd "$repo"; clean_run "${no_agy}:${tool_path}" bash "$helper" todo --agent agy 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "agy is not on PATH" <<<"$out"; then
  fail "missing CLI should fail fast"$'\n'"$out"
fi
if [[ "$(worktree_count)" -ne 0 ]]; then
  fail "missing CLI must not create a worktree"$'\n'"$out"
fi

# not logged in
write_env "HARNESS_AGENT=claude"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" SHIM_LOGGED_OUT=1 bash "$helper" todo --agent claude 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "not logged in" <<<"$out"; then
  fail "logged-out CLI should fail"$'\n'"$out"
fi
if [[ "$(worktree_count)" -ne 0 ]]; then
  fail "logged-out CLI must not create a worktree"$'\n'"$out"
fi

# --auto fills only empty commands, for each agent
for agent in agy claude codex cursor; do
  cat >"${repo}/.harness.env" <<EOF
HARNESS_AGENT=${agent}
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=1
MAX_STUCK=1
EOF
  set +e
  out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" --doctor todo --auto --agent "$agent")"
  status=$?
  set -e
  if [[ "$status" -ne 0 ]] || ! grep -q "agent: ${agent} (source: --agent)" <<<"$out"; then
    fail "--auto --doctor ${agent} failed"$'\n'"$out"
  fi
done

# --auto must not overwrite an existing command
write_env "HARNESS_AGENT=claude"
printf 'AGENT_CMD=node %s\n' "$generator" >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${shims}:${tool_path}" bash "$helper" todo --auto --agent claude 2>&1)"
status=$?
set -e
if [[ "$status" -eq 1 ]] || grep -q -- "--permission-mode auto" <<<"$out"; then
  fail "--auto overwrote AGENT_CMD"$'\n'"$out"
fi
if ! grep -q "agent: claude" <<<"$out"; then
  fail "--auto run did not resolve claude"$'\n'"$out"
fi
rm -rf "${repo}/.worktrees"

# doctor collects problems and creates no worktree
write_env "HARNESS_AGENT=agy"
printf 'AGENT_CMD=codex exec dummy\n' >>"${repo}/.harness.env"
set +e
out="$(cd "$repo"; clean_run "${no_agy}:${tool_path}" bash "$helper" --doctor todo --agent agy 2>&1)"
status=$?
set -e
if [[ "$status" -ne 1 ]] || ! grep -q "DOCTOR: FAIL" <<<"$out"; then
  fail "--doctor should collect failures"$'\n'"$out"
fi
if ! grep -q "FAIL:" <<<"$out"; then
  fail "--doctor should print FAIL lines"$'\n'"$out"
fi
if [[ "$(worktree_count)" -ne 0 ]]; then
  fail "--doctor must not create a worktree"$'\n'"$out"
fi

echo "OK: agent resolution tests passed"
