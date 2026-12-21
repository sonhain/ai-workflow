# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/portable-ai-workflow-skills-7012`

## What Changed

- Added `/s`, `/m`, and `/l` size shortcuts and registered them in plugin
  manifests (40 skills, version 1.2.0).

## Obligation Table State

- Active: O-1 through O-9
- Added / Revised / Retired in this unit: O-9 added
- Retained functionality: 9/9
- Conformance: 9/9

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` passed (40 SKILL.md)
- Build: not applicable
- Unit / integration tests: `bash scripts/test-install.sh` passed
- Runtime: `npx skills@latest add /workspace --list` found 40 skills

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
