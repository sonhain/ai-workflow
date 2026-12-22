# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/test-integrity-guards-8fec`

## What Changed

- Added an unconditional Test Integrity rule across always-on files and
  workflow skills, including Size S.
- Added `scripts/check-test-integrity.sh`, `scripts/test-lock.sh`,
  `scripts/guard-test-edits.py`, and hook templates.
- Plugin manifests bumped to 1.5.0.

## Obligation Table State

- Active: O-1 through O-12
- Added / Revised / Retired in this unit: O-12 added
- Retained functionality: 12/12
- Conformance: 12/12

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py`
- Build: not applicable
- Unit / integration tests: `bash scripts/test-check-test-integrity.sh`
- Runtime: not applicable

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
