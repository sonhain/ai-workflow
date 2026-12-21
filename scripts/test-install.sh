#!/usr/bin/env bash
# Smoke-test the Bash installer against a temporary project directory.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
cleanup() {
	rm -rf "$TMP"
}
trap cleanup EXIT

bash "$REPO/scripts/install.sh" --target "$TMP" --dest cursor --skills "grill-with-docs,long-horizon-coding,tdd"

test -f "$TMP/.cursor/skills/grill-with-docs/SKILL.md"
test -f "$TMP/.cursor/skills/long-horizon-coding/SKILL.md"
test -f "$TMP/.cursor/skills/tdd/SKILL.md"
test -f "$TMP/.cursor/skills/tdd/tests.md"
test ! -d "$TMP/.claude/skills"
test ! -d "$TMP/.cursor/skills/compound"

listed="$(bash "$REPO/scripts/install.sh" --list)"
printf '%s\n' "$listed" | grep -qx "setup-ai-workflow"
printf '%s\n' "$listed" | grep -qx "setup-matt-pocock-skills"
printf '%s\n' "$listed" | grep -qx "compound"
printf '%s\n' "$listed" | grep -qx "grill-to-doc"
printf '%s\n' "$listed" | grep -qx "independent-review"
printf '%s\n' "$listed" | grep -qx "size-task"
printf '%s\n' "$listed" | grep -qx "s"
printf '%s\n' "$listed" | grep -qx "m"
printf '%s\n' "$listed" | grep -qx "l"

echo "Install smoke test passed."
