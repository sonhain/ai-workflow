#!/usr/bin/env python3
"""Validate every SKILL.md: YAML frontmatter, non-empty body, relative links."""

from __future__ import annotations

import re
import sys
from pathlib import Path

try:
	import yaml
except ImportError:  # pragma: no cover - fallback for minimal environments
	yaml = None

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "skills"
LINK_RE = re.compile(r"\[[^\]]*\]\(([^)]+)\)")
FRONTMATTER_RE = re.compile(r"^---\r?\n(.*?)\r?\n---\r?\n?", re.DOTALL)
FENCE_RE = re.compile(r"```.*?```", re.DOTALL)


def parse_frontmatter(raw: str) -> dict:
	if yaml is not None:
		data = yaml.safe_load(raw)
		if data is None:
			return {}
		if not isinstance(data, dict):
			raise ValueError("frontmatter is not a mapping")
		return data

	data: dict = {}
	for line in raw.splitlines():
		if not line.strip() or line.lstrip().startswith("#"):
			continue
		if line.startswith(" ") or line.startswith("\t"):
			continue
		if ":" not in line:
			raise ValueError(f"invalid frontmatter line: {line}")
		key, value = line.split(":", 1)
		data[key.strip()] = value.strip().strip("\"'")
	return data


def is_external(target: str) -> bool:
	lowered = target.lower()
	return (
		lowered.startswith("http://")
		or lowered.startswith("https://")
		or lowered.startswith("mailto:")
		or lowered.startswith("tel:")
		or target.startswith("#")
	)


def looks_like_file_link(target: str) -> bool:
	if "/" in target or target.startswith("."):
		return True
	return bool(re.search(r"\.[A-Za-z0-9]+$", target))


def check_links(path: Path, text: str, failures: list[str]) -> None:
	stripped = FENCE_RE.sub("", text)
	for match in LINK_RE.finditer(stripped):
		target = match.group(1).strip()
		if not target or is_external(target):
			continue
		target = target.split()[0].strip("<>")
		target = target.split("#", 1)[0]
		if not target or not looks_like_file_link(target):
			continue
		resolved = (path.parent / target).resolve()
		if not resolved.exists():
			rel = path.relative_to(ROOT)
			failures.append(f"{rel}: broken relative link `{target}`")


def skill_files() -> list[Path]:
	return sorted(SKILLS.rglob("SKILL.md"))


def main() -> int:
	failures: list[str] = []
	files = skill_files()
	if not files:
		print("no SKILL.md files found under skills/", file=sys.stderr)
		return 1

	for path in files:
		rel = path.relative_to(ROOT)
		text = path.read_text(encoding="utf-8")
		match = FRONTMATTER_RE.match(text)
		if not match:
			failures.append(f"{rel}: no frontmatter block")
			continue
		try:
			data = parse_frontmatter(match.group(1))
		except Exception as err:  # noqa: BLE001 - report parser errors as failures
			failures.append(f"{rel}: invalid YAML frontmatter ({err})")
			continue

		for key in ("name", "description"):
			value = data.get(key)
			if not isinstance(value, str) or not value.strip():
				failures.append(f"{rel}: missing `{key}`")

		name = data.get("name")
		if isinstance(name, str) and name.strip() and name.strip() != path.parent.name:
			failures.append(
				f"{rel}: name `{name}` does not match folder `{path.parent.name}`"
			)

		body = text[match.end() :].strip()
		if not body:
			failures.append(f"{rel}: empty body")

		check_links(path, text, failures)

		for extra in path.parent.rglob("*.md"):
			if extra == path:
				continue
			check_links(extra, extra.read_text(encoding="utf-8"), failures)

	if failures:
		print("\n".join(failures), file=sys.stderr)
		print(f"\n{len(failures)} skill validation error(s).", file=sys.stderr)
		return 1

	print(f"Validated {len(files)} SKILL.md files.")
	return 0


if __name__ == "__main__":
	sys.exit(main())
