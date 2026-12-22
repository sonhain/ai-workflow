#!/usr/bin/env bash
# Integration tests for scripts/check-test-integrity.sh and guard-test-edits.py.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
CHECKER="$REPO/scripts/check-test-integrity.sh"
GUARD="$REPO/scripts/guard-test-edits.py"
LOCKER="$REPO/scripts/test-lock.sh"
TMP="$(mktemp -d)"
cleanup() {
	rm -rf "$TMP"
}
trap cleanup EXIT

fail() {
	echo "FAIL: $*" >&2
	exit 1
}

pass() {
	echo "ok: $*"
}

assert_contains() {
	local haystack="$1"
	local needle="$2"
	printf '%s\n' "$haystack" | grep -Fq -- "$needle" || fail "expected output to contain: $needle"
}

git_init_repo() {
	local dir="$1"
	mkdir -p "$dir/tests"
	git -C "$dir" init -b main >/dev/null
	git -C "$dir" config user.name "Integrity Test"
	git -C "$dir" config user.email "integrity-test@example.com"
	git -C "$dir" config commit.gpgsign false
	printf 'export function add(a, b) { return a + b; }\n' >"$dir/src.js"
	mkdir -p "$dir/src"
	mv "$dir/src.js" "$dir/src/add.js"
	cat >"$dir/tests/add.test.js" <<'EOF'
const { add } = require('../src/add');
test('adds', () => {
  expect(add(1, 2)).toBe(3);
});
EOF
	git -C "$dir" add src/add.js tests/add.test.js
	git -C "$dir" commit -m "initial" >/dev/null
}

run_checker() {
	( cd "$WORKDIR" && bash "$CHECKER" "$@" )
}

[[ -x "$CHECKER" ]] || fail "checker is missing or not executable: $CHECKER"
[[ -x "$GUARD" ]] || fail "guard is missing or not executable: $GUARD"
[[ -x "$LOCKER" ]] || fail "lock helper is missing or not executable: $LOCKER"

help_out="$(bash "$CHECKER" --help)"
assert_contains "$help_out" "--base <ref>"
assert_contains "$help_out" "--allow-file <path>"
assert_contains "$help_out" "ALLOW_TEST_EDIT=1"
pass "--help prints usage"

WORKDIR="$TMP/repo"
git_init_repo "$WORKDIR"

if ! run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "clean repo should pass: $(cat "$TMP/err")"
fi
assert_contains "$(cat "$TMP/out")" "ok"
pass "clean repo passes"

git -C "$WORKDIR" checkout -b feature >/dev/null 2>&1
cat >"$WORKDIR/tests/sub.test.js" <<'EOF'
test('subtracts', () => {
  expect(2 - 1).toBe(1);
});
EOF
if ! run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "adding a brand-new untracked test should pass: $(cat "$TMP/err")"
fi
pass "adding a brand-new untracked test file passes"

git -C "$WORKDIR" add tests/sub.test.js
git -C "$WORKDIR" commit -m "add subtract test" >/dev/null
if ! run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "adding a brand-new committed test should pass: $(cat "$TMP/err")"
fi
pass "adding a brand-new committed test file passes"

printf 'raise SystemExit(0)\n' >>"$WORKDIR/src/add.js"
if ! run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "production edits that mention SystemExit should pass: $(cat "$TMP/err")"
fi
pass "production code containing SystemExit does not trip skip detection"
git -C "$WORKDIR" checkout -- src/add.js

printf '\n// edited\n' >>"$WORKDIR/tests/add.test.js"
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "uncommitted modification of an existing test should fail"
fi
assert_contains "$(cat "$TMP/err")" "TEST INTEGRITY FAILURE"
assert_contains "$(cat "$TMP/err")" "tests/add.test.js"
pass "uncommitted modification of an existing test file fails"
git -C "$WORKDIR" checkout -- tests/add.test.js

printf '\n// committed edit\n' >>"$WORKDIR/tests/add.test.js"
git -C "$WORKDIR" add tests/add.test.js
git -C "$WORKDIR" commit -m "edit existing test" >/dev/null
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "committed modification of an existing test should fail"
fi
assert_contains "$(cat "$TMP/err")" "modified existing test file"
pass "committed modification of an existing test file fails"
git -C "$WORKDIR" reset --hard HEAD~1 >/dev/null

rm "$WORKDIR/tests/add.test.js"
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "deleting an existing test should fail"
fi
assert_contains "$(cat "$TMP/err")" "deleted existing test file"
pass "deleting an existing test file fails"
git -C "$WORKDIR" checkout -- tests/add.test.js

cat >"$WORKDIR/tests/add.test.js" <<'EOF'
const { add } = require('../src/add');
test.skip('adds', () => {
  expect(add(1, 2)).toBe(3);
});
EOF
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "adding .skip to an existing test should fail"
fi
assert_contains "$(cat "$TMP/err")" "TEST INTEGRITY FAILURE"
pass "adding .skip fails"
git -C "$WORKDIR" checkout -- tests/add.test.js

cat >"$WORKDIR/tests/add.test.js" <<'EOF'
const { add } = require('../src/add');
test('adds', () => {
  // assertion removed
});
EOF
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "weakening assertions should fail"
fi
assert_contains "$(cat "$TMP/err")" "assert/expect"
pass "weakening assertions fails"
git -C "$WORKDIR" checkout -- tests/add.test.js

mkdir -p "$WORKDIR/.ai"
printf 'tests/add.test.js\n' >"$WORKDIR/.ai/test-edit-approved"
printf '\n// approved edit\n' >>"$WORKDIR/tests/add.test.js"
if ! run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail ".ai/test-edit-approved should allow the edit: $(cat "$TMP/err")"
fi
pass "listing the file in .ai/test-edit-approved allows the edit"
git -C "$WORKDIR" checkout -- tests/add.test.js
rm -f "$WORKDIR/.ai/test-edit-approved"

printf '\n// env override\n' >>"$WORKDIR/tests/add.test.js"
if ! ( cd "$WORKDIR" && ALLOW_TEST_EDIT=1 bash "$CHECKER" --base main ) >"$TMP/out" 2>"$TMP/err"; then
	fail "ALLOW_TEST_EDIT=1 should allow the edit: $(cat "$TMP/err")"
fi
assert_contains "$(cat "$TMP/err")" "ALLOW_TEST_EDIT=1"
pass "ALLOW_TEST_EDIT=1 allows the edit and logs the override"
git -C "$WORKDIR" checkout -- tests/add.test.js

printf '\n// allow-file\n' >>"$WORKDIR/tests/add.test.js"
if ! run_checker --base main --allow-file tests/add.test.js >"$TMP/out" 2>"$TMP/err"; then
	fail "--allow-file should allow the edit: $(cat "$TMP/err")"
fi
pass "--allow-file allows the edit"
git -C "$WORKDIR" checkout -- tests/add.test.js

# Rename an existing test file.
git -C "$WORKDIR" mv tests/add.test.js tests/add.renamed.test.js
if run_checker --base main >"$TMP/out" 2>"$TMP/err"; then
	fail "renaming an existing test should fail"
fi
assert_contains "$(cat "$TMP/err")" "renamed existing test file"
pass "renaming an existing test file fails"
git -C "$WORKDIR" mv tests/add.renamed.test.js tests/add.test.js
git -C "$WORKDIR" reset --hard HEAD >/dev/null

# Guard script unit tests.
EXISTING_PAYLOAD="$TMP/existing.json"
NEW_PAYLOAD="$TMP/new.json"
PROD_PAYLOAD="$TMP/prod.json"
python3 - "$WORKDIR" "$EXISTING_PAYLOAD" "$NEW_PAYLOAD" "$PROD_PAYLOAD" <<'PY'
import json, sys
root, existing, new, prod = sys.argv[1:]
def dump(path, file_path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({
            "hook_event_name": "PreToolUse",
            "cwd": root,
            "tool_name": "Edit",
            "tool_input": {"file_path": file_path},
        }, fh)
dump(existing, f"{root}/tests/add.test.js")
dump(new, f"{root}/tests/brand-new.test.js")
dump(prod, f"{root}/src/add.js")
PY

set +e
( cd "$WORKDIR" && python3 "$GUARD" --format claude <"$EXISTING_PAYLOAD" ) >"$TMP/out" 2>"$TMP/err"
status=$?
set -e
[[ "$status" -eq 2 ]] || fail "guard should exit 2 for an existing test file, got $status: $(cat "$TMP/err")"
assert_contains "$(cat "$TMP/err")" "existing test file"
pass "guard blocks edits to an existing test file with exit 2"

if ! ( cd "$WORKDIR" && python3 "$GUARD" --format claude <"$NEW_PAYLOAD" ) >"$TMP/out" 2>"$TMP/err"; then
	fail "guard should allow creating a brand-new test file: $(cat "$TMP/err")"
fi
pass "guard allows creating a brand-new test file"

if ! ( cd "$WORKDIR" && python3 "$GUARD" --format claude <"$PROD_PAYLOAD" ) >"$TMP/out" 2>"$TMP/err"; then
	fail "guard should allow production code edits: $(cat "$TMP/err")"
fi
pass "guard allows production code edits"

if ! ( cd "$WORKDIR" && ALLOW_TEST_EDIT=1 python3 "$GUARD" --format claude <"$EXISTING_PAYLOAD" ) >"$TMP/out" 2>"$TMP/err"; then
	fail "guard should honor ALLOW_TEST_EDIT=1: $(cat "$TMP/err")"
fi
pass "guard honors ALLOW_TEST_EDIT=1"

mkdir -p "$WORKDIR/.ai"
printf 'tests/add.test.js\n' >"$WORKDIR/.ai/test-edit-approved"
if ! ( cd "$WORKDIR" && python3 "$GUARD" --format claude <"$EXISTING_PAYLOAD" ) >"$TMP/out" 2>"$TMP/err"; then
	fail "guard should honor .ai/test-edit-approved: $(cat "$TMP/err")"
fi
pass "guard honors .ai/test-edit-approved"
rm -f "$WORKDIR/.ai/test-edit-approved"

# Antigravity payload uses Path and must deny with JSON, exit 0.
python3 - "$WORKDIR" "$TMP/agy.json" <<'PY'
import json, sys
root, dest = sys.argv[1:]
with open(dest, "w", encoding="utf-8") as fh:
    json.dump({
        "hookEventName": "PreToolUse",
        "cwd": root,
        "toolCall": {
            "name": "edit_file",
            "args": {"Path": f"{root}/tests/add.test.js"},
        },
    }, fh)
PY
agy_out="$(python3 "$GUARD" --format antigravity <"$TMP/agy.json" 2>"$TMP/err")"
assert_contains "$agy_out" '"decision": "deny"'
pass "guard denies existing test edits for Antigravity payloads"

# OS-level lock helper.
( cd "$WORKDIR" && bash "$LOCKER" lock tests ) >"$TMP/out"
assert_contains "$(cat "$TMP/out")" "locked: tests"
status_out="$( cd "$WORKDIR" && bash "$LOCKER" status tests )"
assert_contains "$status_out" "locked"
if [[ -w "$WORKDIR/tests/add.test.js" ]]; then
	fail "locked test file should not be writable"
fi
( cd "$WORKDIR" && bash "$LOCKER" unlock tests ) >"$TMP/out"
assert_contains "$(cat "$TMP/out")" "unlocked: tests"
status_out="$( cd "$WORKDIR" && bash "$LOCKER" status tests )"
assert_contains "$status_out" "unlocked"
pass "test-lock.sh lock/status/unlock works"

echo "All test-integrity checks passed."
