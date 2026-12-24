# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/harness-agent-resolution-820b`

## What Changed

- Cursor CLI support, multi-marker agent resolution, auth checks, nested
  env stripping, empty `agy` output errors, and `--doctor` collection of
  every problem before a worktree is created.

## Obligation Table State

- Active: O-1 through O-15
- Added / Revised / Retired in this unit: none
- Retained functionality: 15/15
- Conformance: 15/15

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` (43 skills)
- Unit / integration tests: `make verify` green
- Runtime: harness demo, l-harness helper, and agent resolution tests

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
