# Test-edit guard hooks

Copy one template into the matching agent config, then keep
`scripts/guard-test-edits.py` at the repository root (or adjust the command
path).

| Agent | Copy from | Copy to |
| --- | --- | --- |
| Claude Code | `templates/hooks/claude-settings-hooks.json` | merge into `.claude/settings.json` |
| Cursor | `templates/hooks/cursor-hooks.json` | `.cursor/hooks.json` |
| Google Antigravity | `templates/hooks/antigravity-hooks.json` | `.agents/hooks.json` |

The hook blocks edits to **existing** test files and still allows brand-new
test files. Override with `ALLOW_TEST_EDIT=1` or `.ai/test-edit-approved`.

Third-party agent apps without native hooks should rely on
`scripts/check-test-integrity.sh` plus `scripts/test-lock.sh` (Unix) or
`attrib +R` / `scripts/test-lock.ps1` (Windows).
