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
if ! grep -q "F1" <<<"$stuck_out"; then
	fail "stuck summary should list failing feature F1"$'\n'"${stuck_out}"
fi
if ! grep -q "EVAL FAIL" <<<"$stuck_out"; then
	fail "stuck summary should include latest EVAL FAIL reasons"$'\n'"${stuck_out}"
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
	PATH="$bin" bash "$helper" todo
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

echo "OK: all l-harness helper tests passed"
