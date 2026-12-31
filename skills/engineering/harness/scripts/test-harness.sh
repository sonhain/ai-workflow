#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
fixture_dir="${script_dir}/fixtures/todo"
temp_root="$(mktemp -d "${TMPDIR:-/tmp}/test-harness.XXXXXX")"
clone_dir="${temp_root}/todo-fixture"

cleanup() {
  if [[ -d "$clone_dir" ]]; then
    while IFS= read -r worktree; do
      if [[ "$worktree" != "$clone_dir" ]]; then
        git -C "$clone_dir" worktree remove --force "$worktree" >/dev/null 2>&1 || true
      fi
    done < <(git -C "$clone_dir" worktree list --porcelain | awk '/^worktree / { print substr($0, 10) }')
  fi
  rm -rf "$temp_root"
}
trap cleanup EXIT

mkdir -p "$clone_dir"
cp -R "${fixture_dir}/." "$clone_dir/"
git -C "$clone_dir" init -b main >/dev/null
git -C "$clone_dir" config user.name "Harness Test"
git -C "$clone_dir" config user.email "harness-test@example.com"
git -C "$clone_dir" config commit.gpgsign false
git -C "$clone_dir" add .
git -C "$clone_dir" commit -m "todo fixture" >/dev/null

start_branch="$(git -C "$clone_dir" rev-parse --abbrev-ref HEAD)"
start_sha="$(git -C "$clone_dir" rev-parse HEAD)"
main_sha="$(git -C "$clone_dir" rev-parse main)"

generator="${script_dir}/fixtures/fake-generator.mjs"
evaluator="${script_dir}/fixtures/fake-evaluator.mjs"

cli_shims="${temp_root}/cli-shims"
mkdir -p "$cli_shims"
cat >"${cli_shims}/claude" <<'EOF'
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
chmod +x "${cli_shims}/claude"

set +e
output="$(
  cd "$clone_dir"
  PATH="${cli_shims}:$PATH" \
  TASK=todo \
    AGENT_CMD="node ${generator}" \
    EVAL_CMD="node ${evaluator}" \
    HARNESS_AGENT=claude \
    MAX_LOOPS=6 \
    bash "${script_dir}/harness.sh" todo
)"
status=$?
set -e

if [[ "$status" -ne 0 ]]; then
  echo "ERROR: harness demo exited ${status}"
  echo "$output"
  exit 1
fi

if [[ "$(git -C "$clone_dir" rev-parse HEAD)" != "$start_sha" ]]; then
  echo "ERROR: starting branch ${start_branch} moved"
  exit 1
fi

if [[ "$(git -C "$clone_dir" rev-parse --abbrev-ref HEAD)" != "$start_branch" ]]; then
  echo "ERROR: clone left ${start_branch}"
  exit 1
fi

if [[ "$(git -C "$clone_dir" rev-parse main)" != "$main_sha" ]]; then
  echo "ERROR: main moved"
  exit 1
fi

harness_branch=""
harness_branch_count=0
while IFS= read -r candidate; do
  [[ -n "$candidate" ]] || continue
  harness_branch="$candidate"
  harness_branch_count=$((harness_branch_count + 1))
done < <(git -C "$clone_dir" for-each-ref --format='%(refname:short)' refs/heads/swarm | grep '^swarm/h-todo-' || true)

if [[ "$harness_branch_count" -ne 1 || -z "$harness_branch" ]]; then
  echo "ERROR: expected one swarm/h-todo-* branch"
  git -C "$clone_dir" branch
  echo "$output"
  exit 1
fi
swarm_task="${harness_branch#swarm/}"
swarm_task="${swarm_task%/loop}"
worktree_path="${clone_dir}/.worktrees/${swarm_task}/loop"

if [[ ! -d "$worktree_path" ]]; then
  echo "ERROR: worktree missing: ${worktree_path}"
  echo "$output"
  exit 1
fi

if ! grep -q "DONE:" <<<"$output"; then
  echo "ERROR: demo did not print DONE"
  echo "$output"
  exit 1
fi

if ! grep -q "FAIL: F1 - empty or whitespace title was accepted" <<<"$output"; then
  echo "ERROR: demo did not record the seeded F1 evaluator FAIL"
  echo "$output"
  exit 1
fi

features_json="$(git -C "$worktree_path" show HEAD:docs/specs/todo.features.json)"
if ! node -e '
  let features = JSON.parse(process.argv[1]);
  if (features && Array.isArray(features.features)) features = features.features;
  if (!features.every((feature) => feature.passes === true)) process.exit(1);
' "$features_json"; then
  echo "ERROR: worktree features are not all passing"
  echo "$features_json"
  exit 1
fi

start_features="$(git -C "$clone_dir" show "${start_sha}:docs/specs/todo.features.json")"
if ! node -e '
  let features = JSON.parse(process.argv[1]);
  if (features && Array.isArray(features.features)) features = features.features;
  if (!features.every((feature) => feature.passes === false)) process.exit(1);
' "$start_features"; then
  echo "ERROR: starting branch features.json was changed"
  echo "$start_features"
  exit 1
fi

main_features="$(git -C "$clone_dir" show main:docs/specs/todo.features.json)"
if ! node -e '
  let features = JSON.parse(process.argv[1]);
  if (features && Array.isArray(features.features)) features = features.features;
  if (!features.every((feature) => feature.passes === false)) process.exit(1);
' "$main_features"; then
  echo "ERROR: main features.json is not all false"
  echo "$main_features"
  exit 1
fi

fail_log="$(git -C "$worktree_path" log --pretty=%s)"
if ! grep -q "harness: record eval fail F1" <<<"$fail_log"; then
  echo "ERROR: worktree did not commit evaluator FAIL progress"
  echo "$fail_log"
  exit 1
fi

echo "OK: all harness tests passed"
