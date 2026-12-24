# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/l-harness-skill-c769`

## What Changed

- Added user-invoked `/l-harness`: size L grill/plan, harness loop, two
  human gates.
- Helper `run-l-harness.sh` loads `.harness.env`, retries exit 2/3 once,
  and prints a summary.
- Plugin manifests bumped to 1.5.3.

## Obligation Table State

- Active: O-1 through O-14
- Added / Revised / Retired in this unit: O-9 revised, O-14 added
- Retained functionality: 14/14
- Conformance: 14/14

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py` (43 skills)
- Build: not applicable
- Unit / integration tests: `make verify` green
- Runtime: l-harness helper against the todo fixture, including install
  and PATH without `make`

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
