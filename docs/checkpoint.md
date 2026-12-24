# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `cursor/harness-skill-scripts-7318`

## What Changed

- `/harness` runtime ships inside the skill folder.
- Todo demo uses `node verify.mjs` and does not require `make`.
- Fake evaluator picks `HARNESS_CHECK_CMD`, then `verify.mjs`, then
  `make verify` only when `make` exists, then `npm test`, else skip.
- Plugin manifests bumped to 1.5.2.

## Obligation Table State

- Active: O-1 through O-13
- Added / Revised / Retired in this unit: O-13 added
- Retained functionality: 13/13
- Conformance: 13/13

## Verification Stages

- Static / lint: `python3 scripts/check-skills.py`
- Build: not applicable
- Unit / integration tests: `make verify`
- Runtime: installed-skill todo demo, including PATH without `make`

## Failing Checks

- none

## Exact Next Command

```bash
make verify
```
