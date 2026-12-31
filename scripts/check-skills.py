#!/usr/bin/env python3
"""Validate skills and plugin/marketplace manifests."""

from __future__ import annotations

import json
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
PLUGIN_NAME_RE = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")
CURSOR_PLUGIN_KEYS = {
	"name",
	"displayName",
	"description",
	"version",
	"minClientVersions",
	"author",
	"publisher",
	"homepage",
	"repository",
	"license",
	"logo",
	"keywords",
	"category",
	"tags",
	"commands",
	"agents",
	"skills",
	"rules",
	"hooks",
	"variables",
	"mcpServers",
}
CURSOR_MARKETPLACE_KEYS = {"name", "owner", "metadata", "plugins"}
CURSOR_MARKETPLACE_PLUGIN_KEYS = {
	"name",
	"source",
	"description",
	"minClientVersions",
}
ANTIGRAVITY_PLUGIN_KEYS = {
	"$schema",
	"name",
	"displayName",
	"description",
	"version",
	"disabled",
	"logo",
	"suggestedPrompts",
	"skills",
	"author",
	"homepage",
	"repository",
	"license",
	"keywords",
	"extensions",
}
ANTIGRAVITY_NAME_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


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


HARNESS_RUNTIME = (
	"scripts/harness.sh",
	"scripts/ralph-loop.mjs",
	"scripts/evaluate-feature.mjs",
	"scripts/verify-contract.mjs",
	"scripts/json-file.mjs",
	"scripts/scheduler.mjs",
	"scripts/scheduler-status.mjs",
	"scripts/cleanup-worktrees.mjs",
	"scripts/harness-git-gate.mjs",
	"scripts/measure-log.mjs",
	"scripts/run-with-timeout.mjs",
	"scripts/harness-log.mjs",
	"scripts/harness-prompt.mjs",
	"scripts/setup-worktree.mjs",
	"scripts/ui-check.mjs",
	"scripts/run-in-worktree.sh",
	"scripts/worktree-helper.sh",
	"scripts/resolve-agent.sh",
	"scripts/path-normalize.mjs",
	"scripts/path-normalize.sh",
	"scripts/permission-denial.mjs",
	"scripts/write-agy-settings.mjs",
	"scripts/install-into-project.sh",
	"prompts/evaluator.md",
	"prompts/evaluator-ui.md",
	"prompts/generator.md",
)

L_HARNESS_RUNTIME = (
	"scripts/run-l-harness.sh",
	"scripts/test-run-l-harness.sh",
	"templates/harness.env.example",
	"agents/openai.yaml",
)


def skill_files() -> list[Path]:
	return sorted(SKILLS.rglob("SKILL.md"))


def discovered_skill_dirs() -> set[str]:
	return {
		str(path.parent.relative_to(ROOT)).replace("\\", "/")
		for path in skill_files()
	}


def load_json(path: Path, failures: list[str]) -> dict | None:
	rel = path.relative_to(ROOT)
	if not path.is_file():
		failures.append(f"{rel}: missing manifest")
		return None
	try:
		data = json.loads(path.read_text(encoding="utf-8"))
	except json.JSONDecodeError as err:
		failures.append(f"{rel}: invalid JSON ({err})")
		return None
	if not isinstance(data, dict):
		failures.append(f"{rel}: manifest must be a JSON object")
		return None
	return data


def require_string(data: dict, key: str, where: str, failures: list[str]) -> str | None:
	value = data.get(key)
	if not isinstance(value, str) or not value.strip():
		failures.append(f"{where}: missing `{key}`")
		return None
	return value.strip()


def resolve_skill_path(raw: str, base: Path) -> Path:
	return (base / raw).resolve()


def check_skill_refs(
	skills_field: object,
	base: Path,
	where: str,
	failures: list[str],
) -> set[str]:
	listed: set[str] = set()
	if isinstance(skills_field, str):
		paths = [skills_field]
	elif isinstance(skills_field, list) and all(isinstance(item, str) for item in skills_field):
		paths = skills_field
	else:
		failures.append(f"{where}: `skills` must be a string or string array")
		return listed

	for raw in paths:
		if not raw.strip():
			failures.append(f"{where}: empty skill path")
			continue
		if Path(raw).is_absolute() or ".." in Path(raw).parts:
			failures.append(f"{where}: skill path `{raw}` must be relative and stay in the repo")
			continue
		resolved = resolve_skill_path(raw, base)
		skill_md = resolved / "SKILL.md" if resolved.is_dir() else resolved
		if skill_md.name != "SKILL.md":
			skill_md = resolved / "SKILL.md"
		if not skill_md.is_file():
			failures.append(f"{where}: skill path `{raw}` does not contain SKILL.md")
			continue
		try:
			listed.add(str(skill_md.parent.relative_to(ROOT)).replace("\\", "/"))
		except ValueError:
			failures.append(f"{where}: skill path `{raw}` resolves outside the repository")
	return listed


def check_plugin_manifest(
	path: Path,
	failures: list[str],
	*,
	cursor_schema: bool,
) -> tuple[str | None, set[str]]:
	data = load_json(path, failures)
	if data is None:
		return None, set()
	where = str(path.relative_to(ROOT))
	name = require_string(data, "name", where, failures)
	if name and not PLUGIN_NAME_RE.match(name):
		failures.append(f"{where}: `name` must be lowercase kebab-case")
	require_string(data, "description", where, failures)
	require_string(data, "version", where, failures)
	if cursor_schema:
		extra = sorted(set(data) - CURSOR_PLUGIN_KEYS)
		if extra:
			failures.append(f"{where}: unsupported keys {extra}")
		author = data.get("author")
		if author is not None:
			if not isinstance(author, dict) or not isinstance(author.get("name"), str):
				failures.append(f"{where}: `author.name` is required when author is set")
			elif set(author) - {"name", "email"}:
				failures.append(f"{where}: Cursor `author` allows only `name` and `email`")
	listed = check_skill_refs(data.get("skills"), path.parent.parent, where, failures)
	return name, listed


def check_marketplace_manifest(
	path: Path,
	plugin_name: str | None,
	failures: list[str],
	*,
	cursor_schema: bool,
) -> None:
	data = load_json(path, failures)
	if data is None:
		return
	where = str(path.relative_to(ROOT))
	require_string(data, "name", where, failures)
	owner = data.get("owner")
	if not isinstance(owner, dict) or not isinstance(owner.get("name"), str) or not owner["name"].strip():
		failures.append(f"{where}: missing `owner.name`")
	plugins = data.get("plugins")
	if not isinstance(plugins, list) or not plugins:
		failures.append(f"{where}: `plugins` must be a non-empty array")
		return
	if cursor_schema:
		extra = sorted(set(data) - CURSOR_MARKETPLACE_KEYS)
		if extra:
			failures.append(f"{where}: unsupported keys {extra}")
	for index, entry in enumerate(plugins):
		entry_where = f"{where} plugins[{index}]"
		if not isinstance(entry, dict):
			failures.append(f"{entry_where}: entry must be an object")
			continue
		name = require_string(entry, "name", entry_where, failures)
		source = require_string(entry, "source", entry_where, failures)
		if cursor_schema:
			extra = sorted(set(entry) - CURSOR_MARKETPLACE_PLUGIN_KEYS)
			if extra:
				failures.append(f"{entry_where}: unsupported keys {extra}")
		if plugin_name and name and name != plugin_name:
			failures.append(
				f"{entry_where}: name `{name}` does not match plugin `{plugin_name}`"
			)
		if not source:
			continue
		if Path(source).is_absolute() or ".." in Path(source).parts:
			failures.append(f"{entry_where}: source `{source}` must be a relative path")
			continue
		plugin_root = (ROOT / source).resolve()
		if not plugin_root.is_dir():
			failures.append(f"{entry_where}: source `{source}` does not exist")
			continue
		manifest_name = (
			".cursor-plugin/plugin.json" if cursor_schema else ".claude-plugin/plugin.json"
		)
		if not (plugin_root / manifest_name).is_file():
			failures.append(
				f"{entry_where}: source `{source}` is missing `{manifest_name}`"
			)


def skills_under_bucket(bucket: Path) -> set[str]:
	found: set[str] = set()
	if not bucket.is_dir():
		return found
	for skill_md in bucket.glob("*/SKILL.md"):
		found.add(str(skill_md.parent.relative_to(ROOT)).replace("\\", "/"))
	return found


def check_antigravity_manifest(failures: list[str]) -> str | None:
	path = ROOT / ".antigravity-plugin" / "plugin.json"
	data = load_json(path, failures)
	if data is None:
		return None
	where = str(path.relative_to(ROOT))
	extra = sorted(set(data) - ANTIGRAVITY_PLUGIN_KEYS)
	if extra:
		failures.append(f"{where}: unsupported keys {extra}")
	name = require_string(data, "name", where, failures)
	if name and not ANTIGRAVITY_NAME_RE.match(name):
		failures.append(f"{where}: `name` must match ^[a-z0-9]+(-[a-z0-9]+)*$")
	require_string(data, "displayName", where, failures)
	require_string(data, "description", where, failures)
	version = require_string(data, "version", where, failures)
	schema = data.get("$schema")
	if schema != "https://antigravity.google/schemas/v1/plugin.json":
		failures.append(f"{where}: `$schema` must be the official v1 plugin schema")
	prompts = data.get("suggestedPrompts")
	if not isinstance(prompts, list) or not prompts:
		failures.append(f"{where}: `suggestedPrompts` must be a non-empty array")
	elif len(prompts) > 3:
		failures.append(f"{where}: `suggestedPrompts` allows at most 3 items")
	else:
		for index, prompt in enumerate(prompts):
			if not isinstance(prompt, str) or not prompt.strip():
				failures.append(f"{where}: suggestedPrompts[{index}] must be a non-empty string")
	author = data.get("author")
	if not isinstance(author, dict) or not isinstance(author.get("name"), str):
		failures.append(f"{where}: `author.name` is required")
	elif set(author) - {"name", "email", "url"}:
		failures.append(f"{where}: `author` allows only `name`, `email`, and `url`")
	skills_field = data.get("skills")
	if isinstance(skills_field, str):
		skill_paths = [skills_field]
	elif isinstance(skills_field, list) and all(isinstance(item, str) for item in skills_field):
		skill_paths = skills_field
	else:
		failures.append(f"{where}: `skills` must be a string or string array")
		skill_paths = []
	listed: set[str] = set()
	for raw in skill_paths:
		if Path(raw).is_absolute() or ".." in Path(raw).parts:
			failures.append(f"{where}: skill path `{raw}` must be relative and stay in the repo")
			continue
		resolved = (ROOT / raw).resolve()
		if not resolved.is_dir():
			failures.append(f"{where}: skill path `{raw}` does not exist")
			continue
		listed |= skills_under_bucket(resolved)
	discovered = discovered_skill_dirs()
	missing = sorted(discovered - listed)
	extra_skills = sorted(listed - discovered)
	if missing:
		failures.append(f"{where}: missing skills {missing}")
	if extra_skills:
		failures.append(f"{where}: unknown skills {extra_skills}")
	return version


def check_manifests(failures: list[str]) -> None:
	discovered = discovered_skill_dirs()
	claude_name, claude_skills = check_plugin_manifest(
		ROOT / ".claude-plugin" / "plugin.json",
		failures,
		cursor_schema=False,
	)
	cursor_name, cursor_skills = check_plugin_manifest(
		ROOT / ".cursor-plugin" / "plugin.json",
		failures,
		cursor_schema=True,
	)
	check_marketplace_manifest(
		ROOT / ".claude-plugin" / "marketplace.json",
		claude_name,
		failures,
		cursor_schema=False,
	)
	check_marketplace_manifest(
		ROOT / ".cursor-plugin" / "marketplace.json",
		cursor_name,
		failures,
		cursor_schema=True,
	)
	for label, listed in (
		(".claude-plugin/plugin.json", claude_skills),
		(".cursor-plugin/plugin.json", cursor_skills),
	):
		missing = sorted(discovered - listed)
		extra = sorted(listed - discovered)
		if missing:
			failures.append(f"{label}: missing skills {missing}")
		if extra:
			failures.append(f"{label}: unknown skills {extra}")
	if claude_name and cursor_name and claude_name != cursor_name:
		failures.append(
			"plugin name mismatch between .claude-plugin/plugin.json and "
			".cursor-plugin/plugin.json"
		)
	antigravity_version = check_antigravity_manifest(failures)
	claude_plugin = load_json(ROOT / ".claude-plugin" / "plugin.json", failures)
	cursor_plugin = load_json(ROOT / ".cursor-plugin" / "plugin.json", failures)
	versions = {
		".claude-plugin/plugin.json": None if claude_plugin is None else claude_plugin.get("version"),
		".cursor-plugin/plugin.json": None if cursor_plugin is None else cursor_plugin.get("version"),
		".antigravity-plugin/plugin.json": antigravity_version,
	}
	unique_versions = {value for value in versions.values() if value}
	if len(unique_versions) > 1:
		failures.append(f"plugin version mismatch: {versions}")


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

		# Skill folders may ship extra assets. scripts/, prompts/, agents/,
		# and other sibling files are allowed; only SKILL.md is required.
		for extra in path.parent.rglob("*.md"):
			if extra == path:
				continue
			check_links(extra, extra.read_text(encoding="utf-8"), failures)

		if path.parent.name == "harness":
			for required in HARNESS_RUNTIME:
				if not (path.parent / required).is_file():
					failures.append(f"{rel}: missing runtime file `{required}`")

		if path.parent.name == "l-harness":
			for required in L_HARNESS_RUNTIME:
				if not (path.parent / required).is_file():
					failures.append(f"{rel}: missing runtime file `{required}`")

	check_manifests(failures)

	if failures:
		print("\n".join(failures), file=sys.stderr)
		print(f"\n{len(failures)} skill validation error(s).", file=sys.stderr)
		return 1

	print(f"Validated {len(files)} SKILL.md files and plugin manifests.")
	return 0


if __name__ == "__main__":
	sys.exit(main())
