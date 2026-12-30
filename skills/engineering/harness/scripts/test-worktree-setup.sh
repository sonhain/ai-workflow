#!/usr/bin/env bash
# Prove the harness worktree can run when .agents and node_modules are gitignored.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
temp_root="$(mktemp -d "${TMPDIR:-/tmp}/harness-setup.XXXXXX")"
repo="${temp_root}/project"
cleanup() {
  if [[ -d "$repo" ]]; then
    while IFS= read -r worktree; do
      if [[ "$worktree" != "$repo" ]]; then
        git -C "$repo" worktree remove --force "$worktree" >/dev/null 2>&1 || true
      fi
    done < <(git -C "$repo" worktree list --porcelain 2>/dev/null | awk '/^worktree / { print substr($0, 10) }')
  fi
  rm -rf "$temp_root"
}
trap cleanup EXIT

mkdir -p "${repo}/docs/specs" "${repo}/.agents/skills/harness/prompts" "${temp_root}/cli-shims"
cat >"${temp_root}/cli-shims/claude" <<'EOF'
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
chmod +x "${temp_root}/cli-shims/claude"
PATH="${temp_root}/cli-shims:$PATH"
git -C "$repo" init -b main >/dev/null
git -C "$repo" config user.name "Setup Test"
git -C "$repo" config user.email "setup-test@example.com"
git -C "$repo" config commit.gpgsign false

cat >"${repo}/.gitignore" <<'EOF'
.agents/
node_modules/
.worktrees/
EOF

cat >"${repo}/docs/specs/todo.features.json" <<'EOF'
[
  {
    "id": "F1",
    "description": "Need setup",
    "steps": ["Confirm node_modules marker exists"],
    "passes": false
  }
]
EOF
printf '# State\n' >"${repo}/docs/specs/todo.state.md"
printf 'generator prompt\n' >"${repo}/.agents/skills/harness/prompts/generator.md"
printf 'evaluator prompt\n' >"${repo}/.agents/skills/harness/prompts/evaluator.md"

generator="${temp_root}/generator.mjs"
evaluator="${temp_root}/evaluator.mjs"
cat >"$generator" <<'EOF'
import { existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
if (!existsSync("node_modules/ready.txt")) {
  console.error("missing node_modules/ready.txt");
  process.exit(1);
}
if (!process.env.HARNESS_PROMPT || !process.env.HARNESS_SKILL_DIR) {
  console.error("missing prompt env");
  process.exit(1);
}
writeFileSync("work.txt", "ok\n");
spawnSync("git", ["add", "work.txt"]);
spawnSync("git", ["commit", "-m", "work"]);
EOF
cat >"$evaluator" <<'EOF'
import { existsSync } from "node:fs";
if (!existsSync("node_modules/ready.txt")) {
  console.log(JSON.stringify({ verdict: "FAIL", reason: "setup missing" }));
  process.exit(0);
}
console.log(JSON.stringify({ verdict: "PASS", reason: "setup present" }));
EOF

git -C "$repo" add .gitignore docs
git -C "$repo" commit -m "contract" >/dev/null

set +e
output="$(
  cd "$repo"
  TASK=todo \
    AGENT_CMD="node ${generator}" \
    EVAL_CMD="node ${evaluator}" \
    HARNESS_SETUP_CMD="mkdir -p node_modules && printf 'ready\n' > node_modules/ready.txt" \
    HARNESS_AGENT=claude \
    MAX_LOOPS=2 \
    bash "${script_dir}/harness.sh" todo
)"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
  echo "ERROR: setup fixture harness exited ${status}"
  echo "$output"
  exit 1
fi
if ! grep -q "DONE:" <<<"$output"; then
  echo "ERROR: setup fixture did not finish"
  echo "$output"
  exit 1
fi
if ! grep -q "SETUP:" <<<"$output"; then
  echo "ERROR: setup fixture did not run setup"
  echo "$output"
  exit 1
fi

echo "OK: worktree setup and gitignored skill paths passed"
