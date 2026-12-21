# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/portable-ai-workflow-skills-7012`

## What Changed

- Canonical Steps 0-7 workflow encoded in skills, docs, templates, and
  plugin manifests.

## Obligation Table State

- Active: O-1 through O-7
- Added / Revised / Retired in this unit: O-7 added
- Retained functionality: 7/7
- Conformance: 7/7

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` passed (37 SKILL.md + manifests)
- Build: not applicable
- Unit / integration tests: `bash scripts/test-install.sh` passed
- Runtime: `npx skills@latest add /workspace --list` found 37 skills

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
