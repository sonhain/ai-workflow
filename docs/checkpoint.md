# Checkpoint

> Update this file before stopping mid-work (context pressure, handoff, end
> of day). The next session reads this file, `docs/obligations.md`, and the
> current branch before editing code.

## Branch

- `harness/parallel-harness`

## What Changed

- Gate 1 approved for `parallel-harness`. Added contract dependency validation,
  measurement, fixed-feature workers, safe dependency copying, parallel
  scheduling, serial merge verification and rollback, events, and status.
- Harness has not run with Codex headless because this machine blocks its
  nested shell runtime. All contract `passes` flags remain false.

## Obligation Table State

- Active: O-1 through O-16; new behavior is pending Gate 2 acceptance.
- Added / Revised / Retired in this unit: none accepted yet.
- Retained functionality: not established; `make verify` cannot run here.
- Conformance: not established; full harness evaluator has not run.

## Verification Stages

- Static / lint: `python scripts/check-skills.py`, `node --check`, and
  `bash -n` passed.
- Unit / integration tests: new scheduler, rollback, status, measurement,
  setup reuse, contract, and single-worker tests passed; existing evaluator and Ralph tests
  passed. Harness install routes and installer smoke tests passed.
- Runtime: fake-agent scheduling passed; real Codex headless run blocked.

## Failing Checks

- `make verify`: `make` is unavailable on PATH.
- `test-run-l-harness.sh`: Git Bash cannot create a symlink under `/tmp`.
- `test-swarm-worktree.sh`: Windows Git reports an unregistered temporary
  worktree during cleanup.
- `test-harness-no-make.sh`: installed demo exits 127 in this environment.
- `/l-harness --doctor`: nested Codex shell launch is blocked by policy.
- Original `p3-gui-verify.harness-log.jsonl` is absent, so speed comparison is
  unmeasured.

## Exact Next Command

```bash
bash skills/engineering/l-harness/scripts/run-l-harness.sh --doctor parallel-harness --agent codex
```
