#!/usr/bin/env bash
# Tests for /l-harness helper: run-l-harness.sh
# Uses a temp git repo and the bundled no-LLM todo fixture.

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
skill_dir="$(cd "${script_dir}/.." && pwd)"
repo_root="$(cd "${skill_dir}/../../.." && pwd)"
harness_scripts="${repo_root}/skills/engineering/harness/scripts"
fixture_dir="${harness_scripts}/fixtures/todo"
helper="${script_dir}/run-l-harness.sh"
template="${skill_dir}/templates/harness.env.example"

temp_root="$(mktemp -d "${TMPDIR:-/tmp}/test-l-harness.XXXXXX")"
cli_shims="${temp_root}/cli-shims"
mkdir -p "$cli_shims"
for cli in claude codex agy; do
	cat >"${cli_shims}/${cli}" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "--version" ]]; then
	echo "shim 0.0.0"
	exit 0
fi
if [[ "${1:-}" == "auth" && "${2:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
if [[ "${1:-}" == "login" && "${2:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
if [[ "${1:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
echo "git version 2.45.0"
exit 0
EOF
	chmod +x "${cli_shims}/${cli}"
done
PATH="${cli_shims}:$PATH"
cleanup() {
	local repo
	for repo in "${temp_root}"/*; do
		[[ -d "$repo/.git" ]] || continue
		while IFS= read -r worktree; do
			if [[ "$worktree" != "$repo" ]]; then
				git -C "$repo" worktree remove --force "$worktree" >/dev/null 2>&1 || true
			fi
		done < <(git -C "$repo" worktree list --porcelain 2>/dev/null | awk '/^worktree / { print substr($0, 10) }')
	done
	rm -rf "$temp_root"
}
trap cleanup EXIT

fail() {
	echo "ERROR: $*" >&2
	exit 1
}

init_todo_repo() {
	local dir="$1"
	mkdir -p "$dir"
	cp -R "${fixture_dir}/." "$dir/"
	git -C "$dir" init -b main >/dev/null
	git -C "$dir" config user.name "L-Harness Test"
	git -C "$dir" config user.email "l-harness-test@example.com"
	git -C "$dir" config commit.gpgsign false
	git -C "$dir" add .
	git -C "$dir" commit -m "todo fixture" >/dev/null
}

write_env() {
	local dir="$1"
	local generator="$2"
	local evaluator="$3"
	cat >"${dir}/.harness.env" <<EOF
AGENT_CMD=node ${generator}
EVAL_CMD=node ${evaluator}
HARNESS_CHECK_CMD=node verify.mjs
HARNESS_AGENT=claude
MAX_LOOPS=6
MAX_STUCK=2
EOF
}

count_harness_branches() {
	local dir="$1"
	git -C "$dir" for-each-ref --format='%(refname:short)' refs/heads/swarm \
		| grep -c '^swarm/h-todo-' || true
}

[[ -f "$helper" ]] || fail "missing helper ${helper}"
[[ -f "$template" ]] || fail "missing template ${template}"
[[ -d "$fixture_dir" ]] || fail "missing todo fixture ${fixture_dir}"

generator="${harness_scripts}/fixtures/fake-generator.mjs"
evaluator="${harness_scripts}/fixtures/fake-evaluator.mjs"

# --- (a) happy path ---
happy="${temp_root}/happy"
init_todo_repo "$happy"
write_env "$happy" "$generator" "$evaluator"
set +e
happy_out="$(
	cd "$happy"
	bash "$helper" todo
)"
happy_status=$?
set -e
if [[ "$happy_status" -ne 0 ]]; then
	fail "happy path exited ${happy_status}"$'\n'"${happy_out}"
fi
if ! grep -q "exit: 0" <<<"$happy_out" && ! grep -q "final exit: 0" <<<"$happy_out"; then
	fail "happy path summary missing final exit 0"$'\n'"${happy_out}"
fi
if ! grep -q "worktree:" <<<"$happy_out"; then
	fail "happy path summary missing worktree"$'\n'"${happy_out}"
fi
if ! grep -q "branch:" <<<"$happy_out"; then
	fail "happy path summary missing branch"$'\n'"${happy_out}"
fi
if [[ "$(count_harness_branches "$happy")" -ne 1 ]]; then
	fail "happy path expected one harness branch"$'\n'"${happy_out}"
fi

# --- (b) config missing ---
missing="${temp_root}/missing"
init_todo_repo "$missing"
set +e
missing_out="$(
	cd "$missing"
	bash "$helper" todo 2>&1
)"
missing_status=$?
set -e
if [[ "$missing_status" -ne 1 ]]; then
	fail "missing config expected exit 1, got ${missing_status}"$'\n'"${missing_out}"
fi
if [[ ! -f "${missing}/.harness.env" ]]; then
	fail "missing config did not create .harness.env"$'\n'"${missing_out}"
fi
if ! grep -q "AGENT_CMD" "${missing}/.harness.env"; then
	fail "created .harness.env is not the template"$'\n'"$(cat "${missing}/.harness.env")"
fi
if [[ ! -f "${missing}/.gitignore" ]] || ! grep -qx '.harness.env' "${missing}/.gitignore"; then
	fail "missing config did not add .harness.env to .gitignore"$'\n'"${missing_out}"
fi
if ! grep -qi "fill" <<<"$missing_out" && ! grep -qi "edit" <<<"$missing_out"; then
	fail "missing config message should ask the user to fill .harness.env"$'\n'"${missing_out}"
fi
if grep -Eqi 'api[_-]?key|sk-|secret' "${missing}/.harness.env"; then
	fail "template must not contain API keys"$'\n'"$(cat "${missing}/.harness.env")"
fi

# --- (c) disallowed key ---
badkey="${temp_root}/badkey"
init_todo_repo "$badkey"
write_env "$badkey" "$generator" "$evaluator"
printf 'OPENAI_API_KEY=sk-test\n' >>"${badkey}/.harness.env"
set +e
badkey_out="$(
	cd "$badkey"
	bash "$helper" todo 2>&1
)"
badkey_status=$?
set -e
if [[ "$badkey_status" -ne 1 ]]; then
	fail "disallowed key expected exit 1, got ${badkey_status}"$'\n'"${badkey_out}"
fi
if ! grep -q "OPENAI_API_KEY" <<<"$badkey_out"; then
	fail "disallowed key error should name the key"$'\n'"${badkey_out}"
fi
if [[ "$(count_harness_branches "$badkey")" -ne 0 ]]; then
	fail "disallowed key must not start the harness"$'\n'"${badkey_out}"
fi

# --- (d) generator that never commits: exit 2, exactly one retry ---
stuck="${temp_root}/stuck"
init_todo_repo "$stuck"
never_commit="${temp_root}/never-commit.mjs"
cat >"$never_commit" <<'EOF'
process.exit(0);
EOF
write_env "$stuck" "$never_commit" "$evaluator"
# MAX_STUCK=2 is already in write_env; keep loops small.
sed -i.bak 's/^MAX_LOOPS=.*/MAX_LOOPS=4/' "${stuck}/.harness.env"
rm -f "${stuck}/.harness.env.bak"
set +e
stuck_out="$(
	cd "$stuck"
	bash "$helper" todo 2>&1
)"
stuck_status=$?
set -e
if [[ "$stuck_status" -ne 2 ]]; then
	fail "stuck generator expected exit 2, got ${stuck_status}"$'\n'"${stuck_out}"
fi
stuck_branches="$(count_harness_branches "$stuck")"
if [[ "$stuck_branches" -ne 2 ]]; then
	fail "stuck generator expected exactly one retry (2 branches), got ${stuck_branches}"$'\n'"${stuck_out}"
fi
if ! grep -q "RETRY: harness exited 2; starting one automatic retry on a new worktree" <<<"$stuck_out"; then
	fail "serial stuck retry must say new worktree"$'\n'"${stuck_out}"
fi
if grep -q "resuming parallel run" <<<"$stuck_out"; then
	fail "serial stuck retry must not claim parallel resume"$'\n'"${stuck_out}"
fi
if ! grep -q "F1" <<<"$stuck_out"; then
	fail "stuck summary should list failing feature F1"$'\n'"${stuck_out}"
fi
if ! grep -q "EVAL FAIL" <<<"$stuck_out"; then
	fail "stuck summary should include latest EVAL FAIL reasons"$'\n'"${stuck_out}"
fi

# --- parallel park retry names resume, not new worktree ---
parallel_retry="${temp_root}/parallel-retry"
mkdir -p "${parallel_retry}/docs/specs" "${parallel_retry}/out"
git -C "$parallel_retry" init -b main >/dev/null
git -C "$parallel_retry" config user.name "L-Harness Test"
git -C "$parallel_retry" config user.email "l-harness-test@example.com"
git -C "$parallel_retry" config commit.gpgsign false
printf '%s\n' '.harness.env' '.worktrees/' '.harness/' >"${parallel_retry}/.gitignore"
cat >"${parallel_retry}/docs/specs/demo.features.json" <<'EOF'
[
  {
    "id": "A",
    "description": "A",
    "steps": ["node verify.mjs"],
    "depends_on": [],
    "files": ["out/A.txt"],
    "passes": false
  }
]
EOF
printf '# State\n' >"${parallel_retry}/docs/specs/demo.state.md"
printf 'process.exit(0)\n' >"${parallel_retry}/verify.mjs"
cat >"${parallel_retry}/fail-agent.mjs" <<'EOF'
process.exit(1);
EOF
cat >"${parallel_retry}/fake-eval.mjs" <<'EOF'
console.log(JSON.stringify({ verdict: "FAIL", reason: "missing" }));
EOF
git -C "$parallel_retry" add .
git -C "$parallel_retry" commit -m "parallel fixture" >/dev/null
write_env "$parallel_retry" "${parallel_retry}/fail-agent.mjs" "${parallel_retry}/fake-eval.mjs"
cat >>"${parallel_retry}/.harness.env" <<'EOF'
HARNESS_WORKERS=1
HARNESS_FEATURE_MAX_FAILS=1
HARNESS_FEATURE_MAX_LOOPS=1
HARNESS_MERGE_VERIFY_CMD=node verify.mjs
MAX_LOOPS=2
EOF
set +e
parallel_retry_out="$(
	cd "$parallel_retry"
	bash "$helper" demo 2>&1
)"
parallel_retry_status=$?
set -e
if [[ "$parallel_retry_status" -ne 2 ]]; then
	fail "parallel park expected exit 2, got ${parallel_retry_status}"$'\n'"${parallel_retry_out}"
fi
if ! grep -q "RETRY: harness exited 2; resuming parallel run from " <<<"$parallel_retry_out"; then
	fail "parallel retry must say resuming parallel run"$'\n'"${parallel_retry_out}"
fi
if grep -q "starting one automatic retry on a new worktree" <<<"$parallel_retry_out"; then
	fail "parallel retry must not say new worktree"$'\n'"${parallel_retry_out}"
fi

# --- (e) works with no make on PATH ---
nomake="${temp_root}/nomake"
init_todo_repo "$nomake"
write_env "$nomake" "$generator" "$evaluator"
bin="${temp_root}/bin"
mkdir -p "$bin"
link_tool() {
	local name="$1"
	local src
	src="$(command -v "$name" || true)"
	[[ -n "$src" ]] || fail "required tool not found: $name"
	ln -s "$src" "${bin}/${name}"
}
for tool in node git bash sh env cat mkdir rm cp mv ls dirname basename mktemp date grep awk sed chmod uname touch wc tr head tail cut sort uniq python3; do
	if command -v "$tool" >/dev/null 2>&1; then
		link_tool "$tool"
	fi
done
if PATH="$bin" command -v make >/dev/null 2>&1; then
	fail "stripped PATH still finds make"
fi
set +e
nomake_out="$(
	cd "$nomake"
	PATH="${cli_shims}:$bin" bash "$helper" todo
)"
nomake_status=$?
set -e
if [[ "$nomake_status" -ne 0 ]]; then
	fail "no-make happy path exited ${nomake_status}"$'\n'"${nomake_out}"
fi

# --- install route: Antigravity project copy ---
install_repo="${temp_root}/install"
mkdir -p "$install_repo"
git -C "$install_repo" init -b main >/dev/null
git -C "$install_repo" config user.name "L-Harness Install"
git -C "$install_repo" config user.email "l-harness-install@example.com"
git -C "$install_repo" config commit.gpgsign false
bash "${repo_root}/scripts/install.sh" --dest antigravity --project --target "$install_repo"
installed_helper="${install_repo}/.agents/skills/l-harness/scripts/run-l-harness.sh"
installed_harness="${install_repo}/.agents/skills/harness/scripts/harness.sh"
[[ -f "$installed_helper" ]] || fail "Antigravity project install missing ${installed_helper}"
[[ -f "$installed_harness" ]] || fail "Antigravity project install missing sibling harness"
[[ -f "${install_repo}/.agents/skills/l-harness/templates/harness.env.example" ]] \
	|| fail "installed l-harness is missing templates/harness.env.example"
cp -R "${fixture_dir}/." "$install_repo/"
git -C "$install_repo" add .
git -C "$install_repo" commit -m "todo fixture" >/dev/null
write_env "$install_repo" \
	"${install_repo}/.agents/skills/harness/scripts/fixtures/fake-generator.mjs" \
	"${install_repo}/.agents/skills/harness/scripts/fixtures/fake-evaluator.mjs"
set +e
install_out="$(
	cd "$install_repo"
	bash "$installed_helper" todo
)"
install_status=$?
set -e
if [[ "$install_status" -ne 0 ]]; then
	fail "installed helper exited ${install_status}"$'\n'"${install_out}"
fi

# --- new allowlisted keys ---
allow="${temp_root}/allow"
init_todo_repo "$allow"
write_env "$allow" "$generator" "$evaluator"
cat >>"${allow}/.harness.env" <<'EOF'
ROUND_TIMEOUT_SEC=900
EVAL_TIMEOUT_SEC=600
MAX_TOTAL_MIN=30
HARNESS_SETUP_CMD=true
SETUP_TIMEOUT_SEC=60
HARNESS_UI=0
HARNESS_AGENT=claude
HARNESS_AUTO=0
EOF
set +e
allow_out="$(
	cd "$allow"
	bash "$helper" todo
)"
allow_status=$?
set -e
if [[ "$allow_status" -ne 0 ]]; then
	fail "allowlisted keys exited ${allow_status}"$'\n'"${allow_out}"
fi

# --- --auto fills claude defaults ---
auto_claude="${temp_root}/auto-claude"
init_todo_repo "$auto_claude"
shim_dir="${temp_root}/shims-claude"
mkdir -p "$shim_dir"
shim_log="${temp_root}/claude-args.log"
cat >"${shim_dir}/claude" <<EOF
#!/usr/bin/env bash
if [[ "\${1:-}" == "--version" ]]; then
	echo "claude shim"
	exit 0
fi
if [[ "\${1:-}" == "auth" && "\${2:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
printf '%s\n' "\$*" >>"${shim_log}"
if printf '%s' "\${HARNESS_PROMPT}" | grep -q evaluator; then
	exec node "${evaluator}"
fi
exec node "${generator}"
EOF
chmod +x "${shim_dir}/claude"
cat >"${auto_claude}/.harness.env" <<'EOF'
HARNESS_AUTO=1
HARNESS_AGENT=claude
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=6
MAX_STUCK=2
EOF
set +e
auto_claude_out="$(
	cd "$auto_claude"
	PATH="${shim_dir}:$PATH" bash "$helper" todo --auto
)"
auto_claude_status=$?
set -e
if [[ "$auto_claude_status" -ne 0 ]]; then
	fail "--auto claude exited ${auto_claude_status}"$'\n'"${auto_claude_out}"
fi
if ! grep -q -- "--permission-mode auto" "$shim_log"; then
	fail "--auto claude generator missing --permission-mode auto"$'\n'"$(cat "$shim_log")"
fi
if ! grep -q -- "--permission-mode plan" "$shim_log"; then
	fail "--auto claude evaluator missing --permission-mode plan"$'\n'"$(cat "$shim_log")"
fi

# --- --auto fills codex defaults ---
auto_codex="${temp_root}/auto-codex"
init_todo_repo "$auto_codex"
shim_codex="${temp_root}/shims-codex"
mkdir -p "$shim_codex"
codex_log="${temp_root}/codex-args.log"
cat >"${shim_codex}/codex" <<EOF
#!/usr/bin/env bash
if [[ "\${1:-}" == "--version" ]]; then
	echo "codex shim"
	exit 0
fi
if [[ "\${1:-}" == "login" && "\${2:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
printf '%s\n' "\$*" >>"${codex_log}"
if printf '%s' "\${HARNESS_PROMPT}" | grep -q evaluator; then
	exec node "${evaluator}"
fi
exec node "${generator}"
EOF
chmod +x "${shim_codex}/codex"
cat >"${auto_codex}/.harness.env" <<'EOF'
HARNESS_AGENT=codex
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=6
MAX_STUCK=2
EOF
set +e
auto_codex_out="$(
	cd "$auto_codex"
	PATH="${shim_codex}:$PATH" bash "$helper" todo --auto
)"
auto_codex_status=$?
set -e
if [[ "$auto_codex_status" -ne 0 ]]; then
	fail "--auto codex exited ${auto_codex_status}"$'\n'"${auto_codex_out}"
fi
if ! grep -q -- "--sandbox workspace-write" "$codex_log"; then
	fail "--auto codex generator missing workspace-write"$'\n'"$(cat "$codex_log")"
fi
if ! grep -q -- "--sandbox read-only" "$codex_log"; then
	fail "--auto codex evaluator missing read-only"$'\n'"$(cat "$codex_log")"
fi

# --- warning for bypass flags ---
warn_repo="${temp_root}/warn"
init_todo_repo "$warn_repo"
write_env "$warn_repo" "$generator" "$evaluator"
printf 'AGENT_CMD=node %s --yolo\n' "$generator" >"${warn_repo}/.harness.env"
printf 'EVAL_CMD=node %s\n' "$evaluator" >>"${warn_repo}/.harness.env"
printf 'HARNESS_AGENT=claude\n' >>"${warn_repo}/.harness.env"
set +e
warn_out="$(
	cd "$warn_repo"
	bash "$helper" todo 2>&1
)"
warn_status=$?
set -e
if [[ "$warn_status" -ne 0 ]]; then
	fail "warning run exited ${warn_status}"$'\n'"${warn_out}"
fi
if ! grep -q "WARNING:" <<<"$warn_out"; then
	fail "expected WARNING for --yolo"$'\n'"${warn_out}"
fi

# --- --status ---
set +e
status_out="$(
	cd "$happy"
	bash "$helper" --status todo
)"
status_code=$?
set -e
if [[ "$status_code" -ne 0 ]]; then
	fail "--status exited ${status_code}"$'\n'"${status_out}"
fi
if ! grep -q "worktree:" <<<"$status_out"; then
	fail "--status missing worktree"$'\n'"${status_out}"
fi
if ! grep -q "last log:" <<<"$status_out"; then
	fail "--status missing last log"$'\n'"${status_out}"
fi

# --- --diagram ---
set +e
diagram_out="$(
	cd "$happy"
	bash "$helper" --diagram todo
)"
diagram_code=$?
set -e
if [[ "$diagram_code" -ne 0 ]]; then
	fail "--diagram exited ${diagram_code}"$'\n'"${diagram_out}"
fi
diagram_path="$(printf '%s\n' "$diagram_out" | tail -n 1)"
if [[ ! -f "$diagram_path" ]]; then
	fail "--diagram did not write flow.md"$'\n'"${diagram_out}"
fi
if ! grep -q '```mermaid' "$diagram_path"; then
	fail "--diagram missing mermaid fence"$'\n'"$(cat "$diagram_path")"
fi
if ! grep -q 'subgraph features' "$diagram_path"; then
	fail "--diagram missing features subgraph"$'\n'"$(cat "$diagram_path")"
fi
if ! grep -q 'f_F1\["F1' "$diagram_path"; then
	fail "--diagram missing F1 node"$'\n'"$(cat "$diagram_path")"
fi
if ! grep -q 'todo-cli-coherent' "$diagram_path"; then
	fail "--diagram missing invariant link"$'\n'"$(cat "$diagram_path")"
fi
if ! grep -q 'gate1\["Gate 1"\]' "$diagram_path"; then
	fail "--diagram missing harness lane"$'\n'"$(cat "$diagram_path")"
fi

# --- --doctor ---
set +e
doctor_out="$(
	cd "$happy"
	bash "$helper" --doctor todo
)"
doctor_status=$?
set -e
if [[ "$doctor_status" -ne 0 ]]; then
	fail "--doctor exited ${doctor_status}"$'\n'"${doctor_out}"
fi
if ! grep -q "PASS: bash:" <<<"$doctor_out"; then
	fail "--doctor missing bash PASS"$'\n'"${doctor_out}"
fi
if ! grep -q "DOCTOR: PASS" <<<"$doctor_out"; then
	fail "--doctor did not print DOCTOR: PASS"$'\n'"${doctor_out}"
fi

# --- doctor warns when parallel MAX_LOOPS < pending features ---
loops_warn="${temp_root}/loops-warn"
mkdir -p "${loops_warn}/docs/specs"
git -C "$loops_warn" init -b main >/dev/null
git -C "$loops_warn" config user.name "L-Harness Test"
git -C "$loops_warn" config user.email "l-harness-test@example.com"
git -C "$loops_warn" config commit.gpgsign false
printf '%s\n' '.harness.env' >"${loops_warn}/.gitignore"
cat >"${loops_warn}/docs/specs/demo.features.json" <<'EOF'
{
  "features": [
    {"id":"A","description":"A","steps":["x"],"depends_on":[],"files":["a.txt"],"passes":false},
    {"id":"B","description":"B","steps":["x"],"depends_on":[],"files":["b.txt"],"passes":false},
    {"id":"C","description":"C","steps":["x"],"depends_on":[],"files":["c.txt"],"passes":false}
  ],
  "invariants": [
    {"id":"abc-coexist","description":"fixture","features":["A","B","C"],"test":"true"}
  ]
}
EOF
printf '# State\n' >"${loops_warn}/docs/specs/demo.state.md"
git -C "$loops_warn" add .
git -C "$loops_warn" commit -m "parallel fixture" >/dev/null
cat >"${loops_warn}/.harness.env" <<'EOF'
AGENT_CMD=node -e "process.exit(0)"
EVAL_CMD=node -e "process.exit(0)"
HARNESS_AGENT=claude
MAX_LOOPS=1
EOF
set +e
loops_warn_out="$(
	cd "$loops_warn"
	PATH="${cli_shims}:$PATH" bash "$helper" --doctor demo 2>&1
)"
loops_warn_status=$?
set -e
if [[ "$loops_warn_status" -ne 0 ]]; then
	fail "--doctor loops warn exited ${loops_warn_status}"$'\n'"${loops_warn_out}"
fi
if ! grep -q "WARN: MAX_LOOPS=1 < 3 pending features" <<<"$loops_warn_out"; then
	fail "--doctor missing MAX_LOOPS parallel warning"$'\n'"${loops_warn_out}"
fi
if ! grep -q "DOCTOR: PASS" <<<"$loops_warn_out"; then
	fail "--doctor loops warn should still PASS"$'\n'"${loops_warn_out}"
fi

# --- --auto fills agy defaults ---
auto_agy="${temp_root}/auto-agy"
init_todo_repo "$auto_agy"
shim_agy="${temp_root}/shims-agy"
mkdir -p "$shim_agy"
agy_log="${temp_root}/agy-args.log"
cat >"${shim_agy}/agy" <<EOF
#!/usr/bin/env bash
if [[ "\${1:-}" == "--version" ]]; then
	echo "agy 0.0.0-test"
	exit 0
fi
printf '%s\n' "\$*" >>"${agy_log}"
if printf '%s' "\$*" | grep -q 'Run git --version'; then
	if [[ "\${DOCTOR_SMOKE_CASE:-}" == "empty" ]]; then echo '{"response":""}'; exit 3; fi
	if [[ "\${DOCTOR_SMOKE_CASE:-}" == "denied" ]]; then echo '{"response":"git version 2.45.0","denied_actions":["RunCommand"]}'; exit 3; fi
	if [[ "\${DOCTOR_SMOKE_CASE:-}" == "timeout" ]]; then echo '{"response":"git version 2.45.0","error":"print_timeout"}'; exit 3; fi
	echo '{"response":"git version 2.45.0"}'
	exit 0
fi
if printf '%s' "\${HARNESS_PROMPT}" | grep -q evaluator; then
	verdict="\$(node "${evaluator}")"
	node -e 'const verdict=process.argv[1]; console.log(JSON.stringify({status:"SUCCESS",response:verdict+"\\n",usage:{input_tokens:9,output_tokens:4,thinking_tokens:1,cache_read_tokens:0,total_tokens:13}}));' "\$verdict"
	exit 0
fi
node "${generator}"
echo '{"status":"SUCCESS","response":"implemented"}'
EOF
chmod +x "${shim_agy}/agy"
cat >"${auto_agy}/.harness.env" <<'EOF'
HARNESS_AGENT=agy
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=6
MAX_STUCK=2
EOF
set +e
auto_agy_out="$(
	cd "$auto_agy"
	PATH="${shim_agy}:$PATH" bash "$helper" todo --auto
)"
auto_agy_status=$?
set -e
if [[ "$auto_agy_status" -ne 0 ]]; then
	fail "--auto agy exited ${auto_agy_status}"$'\n'"${auto_agy_out}"
fi
if grep -q -- "--mode auto" "$agy_log"; then
	fail "--auto agy must not pass --mode auto"$'\n'"$(cat "$agy_log")"
fi
if ! grep -q -- "--settings" "$agy_log"; then
	fail "--auto agy missing --settings"$'\n'"$(cat "$agy_log")"
fi
if grep -q -- "--mode plan" "$agy_log"; then
	fail "--auto agy must not pass --mode plan"$'\n'"$(cat "$agy_log")"
fi
if ! grep -q -- "--output-format json" "$agy_log"; then
	fail "--auto agy missing --output-format json"$'\n'"$(cat "$agy_log")"
fi

# --- --doctor mentions agy auth when HARNESS_AGENT=agy ---
set +e
doctor_agy_out="$(
	cd "$auto_agy"
	PATH="${shim_agy}:$PATH" bash "$helper" --doctor todo
)"
doctor_agy_status=$?
set -e
if [[ "$doctor_agy_status" -ne 0 ]]; then
	fail "--doctor agy exited ${doctor_agy_status}"$'\n'"${doctor_agy_out}"
fi
if ! grep -q "agy" <<<"$doctor_agy_out"; then
	fail "--doctor did not mention agy"$'\n'"${doctor_agy_out}"
fi
if ! grep -qi "authentication required" <<<"$doctor_agy_out"; then
	fail "--doctor missing agy auth hint"$'\n'"${doctor_agy_out}"
fi
if ! grep -q "auth: unverified" <<<"$doctor_agy_out"; then
	fail "--doctor missing agy auth: unverified"$'\n'"${doctor_agy_out}"
fi
if ! grep -q -- '--print-timeout 60s' "$agy_log"; then
	fail "--doctor did not use 60s default timeout"
fi
for smoke_case in timeout empty denied; do
	set +e
	smoke_out="$(cd "$auto_agy"; DOCTOR_SMOKE_CASE="$smoke_case" PATH="${shim_agy}:$PATH" bash "$helper" --doctor todo)"
	smoke_status=$?
	set -e
	if [[ "$smoke_case" == "timeout" ]]; then
		[[ "$smoke_status" -eq 0 && "$smoke_out" == *"WARN: headless smoke test returned git --version"* ]] || fail "timeout with response should WARN"$'\n'"$smoke_out"
	else
		[[ "$smoke_status" -ne 0 && "$smoke_out" == *"FAIL: "* ]] || fail "$smoke_case should FAIL"$'\n'"$smoke_out"
	fi
done
echo 'HARNESS_DOCTOR_TIMEOUT_SEC=75' >>"${auto_agy}/.harness.env"
doctor_agy_out="$(cd "$auto_agy"; PATH="${shim_agy}:$PATH" bash "$helper" --doctor todo)"
[[ "$doctor_agy_out" == *"PASS: headless smoke test: git version 2.45.0"* ]] || fail "doctor did not validate git version"$'\n'"$doctor_agy_out"
grep -q -- '--print-timeout 75s' "$agy_log" || fail "doctor ignored configured timeout"

# --- --auto fills cursor defaults ---
auto_cursor="${temp_root}/auto-cursor"
init_todo_repo "$auto_cursor"
shim_cursor="${temp_root}/shims-cursor"
mkdir -p "$shim_cursor"
cursor_log="${temp_root}/cursor-args.log"
cat >"${shim_cursor}/cursor-agent" <<EOF
#!/usr/bin/env bash
if [[ "\${1:-}" == "--version" ]]; then
	echo "cursor-agent shim"
	exit 0
fi
if [[ "\${1:-}" == "status" ]]; then
	echo "logged in"
	exit 0
fi
printf '%s\n' "\$*" >>"${cursor_log}"
if printf '%s' "\$*" | grep -q 'reply OK'; then
	echo OK
	exit 0
fi
if printf '%s' "\${HARNESS_PROMPT}" | grep -q evaluator; then
	exec node "${evaluator}"
fi
exec node "${generator}"
EOF
chmod +x "${shim_cursor}/cursor-agent"
cat >"${auto_cursor}/.harness.env" <<'EOF'
HARNESS_AGENT=cursor
HARNESS_CHECK_CMD=node verify.mjs
MAX_LOOPS=6
MAX_STUCK=2
EOF
set +e
auto_cursor_out="$(
	cd "$auto_cursor"
	PATH="${shim_cursor}:$PATH" bash "$helper" todo --auto --agent cursor
)"
auto_cursor_status=$?
set -e
if [[ "$auto_cursor_status" -ne 0 ]]; then
	fail "--auto cursor exited ${auto_cursor_status}"$'\n'"${auto_cursor_out}"
fi
if ! grep -q -- "--force" "$cursor_log"; then
	fail "--auto cursor generator missing --force"$'\n'"$(cat "$cursor_log")"
fi
if grep -- "--force" "$cursor_log" | grep -q -- "--mode ask"; then
	fail "--auto cursor evaluator must not use --force"$'\n'"$(cat "$cursor_log")"
fi
if ! grep -q -- "--mode ask" "$cursor_log"; then
	fail "--auto cursor evaluator missing --mode ask"$'\n'"$(cat "$cursor_log")"
fi

echo "OK: all l-harness helper tests passed"
