# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/portable-ai-workflow-skills-7012`

## What Changed

- Added Claude and Cursor plugin/marketplace manifests, validation, and
  plugin install docs.

## Obligation Table State

- Active: O-1, O-2, O-3, O-4, O-5, O-6
- Added / Revised / Retired in this unit: O-6 added
- Retained functionality: 6/6
- Conformance: 6/6

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` passed (31 SKILL.md + manifests)
- Build: not applicable
- Unit / integration tests: `bash scripts/test-install.sh` passed
- Runtime: `npx skills@latest add /workspace --list` found 31 skills

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
