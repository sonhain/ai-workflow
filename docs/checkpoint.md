# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/harness-skill-scripts-7318`

## What Changed

- Moved `/harness` runtime scripts into `skills/engineering/harness/scripts/`
  so every install route ships them with the skill.
- Added a bundled single-worker `worktree-helper.sh` and
  `install-into-project.sh` for vendoring into `<project>/scripts/harness/`.
- Left `scripts/harness/harness.sh` as a thin wrapper around the skill copy.
- Plugin manifests bumped to 1.5.1.

## Obligation Table State

- Active: O-1 through O-13
- Added / Revised / Retired in this unit: O-13 added
- Retained functionality: 13/13
- Conformance: 13/13

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py`
- Build: not applicable
- Unit / integration tests: `make verify`
- Runtime: installed-skill todo demo in `scripts/test-install-harness.sh`

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
