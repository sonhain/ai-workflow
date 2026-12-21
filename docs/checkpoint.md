# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/portable-ai-workflow-skills-7012`

## What Changed

- Portable skills repository with Matt Pocock skills, workflow additions,
  install helpers, and validation.

## Obligation Table State

- Active: O-1, O-2, O-3, O-4
- Added / Revised / Retired in this unit: O-2, O-3, O-4 added; O-1 kept
- Retained functionality: 4/4
- Conformance: 4/4

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` passed (31 SKILL.md)
- Build: not applicable
- Unit / integration tests: `bash scripts/test-install.sh` passed
- Runtime: `npx skills@latest add /workspace --list` found 31 skills

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
