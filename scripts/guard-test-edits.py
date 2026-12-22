#!/usr/bin/env python3
"""Block agent tool calls that edit existing test files.

Reads a PreToolUse JSON payload from stdin. Brand-new test files are allowed.
Existing test files are blocked unless ALLOW_TEST_EDIT=1 or the path is listed
in .ai/test-edit-approved.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

BLOCK_MESSAGE = (
	"Blocked: refusing to edit existing test file {path}. "
	"After a test fails, fix production code only. "
	"If the test is wrong, stop and wait for explicit human approval, then "
	"set ALLOW_TEST_EDIT=1 or list the path in .ai/test-edit-approved."
)

PATH_KEYS = (
	"file_path",
	"path",
	"Path",
	"target_file",
	"filePath",
	"notebook_path",
	"TargetFile",
	"file",
)


def normalize(path: str) -> str:
	return path.replace("\\", "/").lstrip("./")


def is_test_file(path: str) -> bool:
	normalized = normalize(path)
	parts = Path(normalized).parts
	name = Path(normalized).name
	if "tests" in parts or "__tests__" in parts:
		return True
	if name.endswith(".snap"):
		return True
	if ".test." in name or ".spec." in name:
		return True
	stem_ext = name.rsplit(".", 1)
	if len(stem_ext) == 2 and stem_ext[0].endswith("_test"):
		return True
	return False


def repo_root(start: Path | None = None) -> Path:
	cwd = start or Path.cwd()
	for candidate in [cwd, *cwd.parents]:
		if (candidate / ".git").exists() or (candidate / ".ai").exists():
			return candidate
	return cwd


def approved_paths(root: Path) -> set[str]:
	approved: set[str] = set()
	listing = root / ".ai" / "test-edit-approved"
	if not listing.is_file():
		return approved
	for raw in listing.read_text(encoding="utf-8").splitlines():
		line = raw.split("#", 1)[0].strip()
		if line:
			approved.add(normalize(line))
	return approved


def extract_paths(payload: object) -> list[str]:
	found: list[str] = []

	def walk(node: object) -> None:
		if isinstance(node, dict):
			for key, value in node.items():
				if key in PATH_KEYS and isinstance(value, str) and value.strip():
					found.append(value)
				else:
					walk(value)
		elif isinstance(node, list):
			for item in node:
				walk(item)

	walk(payload)
	return found


def detect_format(payload: dict, explicit: str | None) -> str:
	if explicit:
		return explicit
	if "toolCall" in payload:
		return "antigravity"
	if os.environ.get("CURSOR_PROJECT_DIR") or payload.get("hook_event_name") == "preToolUse":
		return "cursor"
	return "claude"


def relative_to_root(path: str, root: Path, cwd: str | None) -> tuple[Path, str]:
	raw = Path(path)
	if not raw.is_absolute():
		base = Path(cwd) if cwd else root
		raw = (base / raw).resolve()
	else:
		raw = raw.resolve()
	try:
		rel = str(raw.relative_to(root.resolve())).replace("\\", "/")
	except ValueError:
		rel = normalize(path)
	return raw, rel


def should_block(path: str, root: Path, cwd: str | None) -> tuple[bool, str]:
	absolute, rel = relative_to_root(path, root, cwd)
	if not is_test_file(rel) and not is_test_file(path):
		return False, rel
	if os.environ.get("ALLOW_TEST_EDIT") == "1":
		print(
			f"guard-test-edits: ALLOW_TEST_EDIT=1 override is active for {rel}",
			file=sys.stderr,
		)
		return False, rel
	approved = approved_paths(root)
	if rel in approved or normalize(path) in approved:
		print(
			f"guard-test-edits: {rel} is listed in .ai/test-edit-approved",
			file=sys.stderr,
		)
		return False, rel
	if absolute.exists():
		return True, rel
	return False, rel


def emit_allow(fmt: str) -> int:
	if fmt == "antigravity":
		print(json.dumps({"decision": "allow"}))
	elif fmt == "cursor":
		print(json.dumps({"permission": "allow"}))
	return 0


def emit_deny(fmt: str, message: str) -> int:
	print(message, file=sys.stderr)
	if fmt == "antigravity":
		print(json.dumps({"decision": "deny", "reason": message}))
		return 0
	if fmt == "cursor":
		print(
			json.dumps(
				{
					"permission": "deny",
					"user_message": message,
					"agent_message": message,
				}
			)
		)
		return 2
	return 2


def parse_args(argv: list[str]) -> str | None:
	fmt = None
	args = argv[1:]
	i = 0
	while i < len(args):
		if args[i] in {"-h", "--help"}:
			print(
				"Usage: scripts/guard-test-edits.py [--format claude|cursor|antigravity]\n"
				"Reads PreToolUse JSON from stdin and blocks edits to existing test files."
			)
			raise SystemExit(0)
		if args[i] == "--format":
			if i + 1 >= len(args):
				print("error: --format requires a value", file=sys.stderr)
				raise SystemExit(2)
			fmt = args[i + 1]
			i += 2
			continue
		print(f"error: unknown option {args[i]}", file=sys.stderr)
		raise SystemExit(2)
	return fmt


def main() -> int:
	explicit = parse_args(sys.argv)
	raw = sys.stdin.read()
	if not raw.strip():
		return emit_allow(explicit or "claude")
	try:
		payload = json.loads(raw)
	except json.JSONDecodeError:
		return emit_deny(explicit or "claude", "Blocked: guard-test-edits could not parse hook JSON")
	if not isinstance(payload, dict):
		return emit_deny(explicit or "claude", "Blocked: guard-test-edits expected a JSON object")

	fmt = detect_format(payload, explicit)
	cwd = payload.get("cwd") if isinstance(payload.get("cwd"), str) else None
	start = Path(cwd).resolve() if cwd else Path.cwd()
	root = repo_root(start)
	for path in extract_paths(payload):
		blocked, rel = should_block(path, root, cwd)
		if blocked:
			return emit_deny(fmt, BLOCK_MESSAGE.format(path=rel))
	return emit_allow(fmt)


if __name__ == "__main__":
	sys.exit(main())
