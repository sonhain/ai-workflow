#!/usr/bin/env bash
# Smoke-test the Bash installer against a temporary project directory.

set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
FAKE_HOME=""
cleanup() {
	rm -rf "$TMP" "$FAKE_HOME"
}
trap cleanup EXIT

bash "$REPO/scripts/install.sh" --target "$TMP" --dest cursor --skills "grill-with-docs,long-horizon-coding,tdd"

test -f "$TMP/.cursor/skills/grill-with-docs/SKILL.md"
test -f "$TMP/.cursor/skills/long-horizon-coding/SKILL.md"
test -f "$TMP/.cursor/skills/tdd/SKILL.md"
test -f "$TMP/.cursor/skills/tdd/tests.md"
test ! -d "$TMP/.claude/skills"
test ! -d "$TMP/.cursor/skills/compound"

bash "$REPO/scripts/install.sh" --target "$TMP" --dest claude --skills "compound"
test -f "$TMP/.claude/skills/compound/SKILL.md"

bash "$REPO/scripts/install.sh" --target "$TMP" --dest codex --skills "tdd"
test -f "$TMP/.agents/skills/tdd/SKILL.md"

bash "$REPO/scripts/install.sh" --target "$TMP" --dest copilot --skills "s"
test -f "$TMP/.agents/skills/s/SKILL.md"

bash "$REPO/scripts/install.sh" --target "$TMP" --dest antigravity --project --skills "m,l"
test -f "$TMP/.agents/skills/m/SKILL.md"
test -f "$TMP/.agents/skills/l/SKILL.md"

FAKE_HOME="$(mktemp -d)"
HOME="$FAKE_HOME" bash "$REPO/scripts/install.sh" --dest antigravity --skills "s"
test -f "$FAKE_HOME/.gemini/config/skills/s/SKILL.md"
rm -rf "$FAKE_HOME"

FAKE_HOME="$(mktemp -d)"
HOME="$FAKE_HOME" bash "$REPO/scripts/install.sh" --target antigravity --skills "verify"
test -f "$FAKE_HOME/.gemini/config/skills/verify/SKILL.md"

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
printf '%s\n' "$listed" | grep -qx "swarm"

echo "Install smoke test passed."
