# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/portable-ai-workflow-skills-7012`

## What Changed

- Wired long-horizon obligation touchpoints into Steps 1, 3/4, and 7.
  Size S stays ceremony-free.

## Obligation Table State

- Active: O-1 through O-8
- Added / Revised / Retired in this unit: O-8 added
- Retained functionality: 8/8
- Conformance: 8/8

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` passed
- Build: not applicable
- Unit / integration tests: `bash scripts/test-install.sh` passed
- Runtime: not applicable

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
