# Spec: parallel-harness

## Goal

- Run independent harness features in isolated worktrees, merge passing results serially into a review branch, and reduce repeated setup and evaluation time.
- Preserve the generator/evaluator separation, git status gate, test integrity, and the two `/l-harness` human gates.

## Out of scope

- Changes to the `hermes-build` Harness view; that repository is not in this workspace.
- Automatic merge into `uat` or `main`.
- Claiming a before/after speedup without the original `p3-gui-verify` log and a comparable rerun.

## Acceptance criteria

- [ ] A measurement command reports setup, agent, evaluation, and per-feature time from an available harness JSONL log, and reports missing data explicitly.
- [ ] The feature contract validates `depends_on`, `files`, and optional `priority`, rejects missing IDs and cycles, and keeps old contracts sequential.
- [ ] `/plan` and Gate 1 describe dependencies, file ownership, and possible concurrent features.
- [ ] A scheduler runs ready, file-disjoint features with 1 to 4 workers, honoring dependencies, priority, total round/time budgets, and per-feature failure limits.
- [ ] Each worker runs one fixed feature in its own worktree. Passing branches enter a serial merge queue; failed merge verification restores a clean integration branch and retries from its new head.
- [ ] Evaluator and git gates remain independent of the generator. No worker merges into `uat` or `main`.
- [ ] Setup reuses dependencies only when safe for the same lockfile; generator uses focused checks while evaluator and merge verification retain full checks.
- [ ] The scheduler writes feature/worker events and offers a status table. Existing single-worker contracts still run correctly.
- [ ] Fake-agent tests cover concurrent speed and dependency order, file overlap, conflict retry, merge rollback, parked features, invalid cycles, and single-worker regression. `make verify` passes.

## Risks

- Worktree dependency reuse may be unsafe across platforms or lockfile changes; fall back to install when identity cannot be proven.
- Concurrent branches can both pass alone and fail together; serialize merges and verify each integration result.
- `p3-gui-verify` timing and token comparison remain unverified until its log and rerun environment are available.

## Related files / modules

- `skills/engineering/harness/scripts/` — runtime, contract, setup, and tests.
- `skills/engineering/l-harness/` — entrypoint, configuration, and Gate 1 documentation.
- `skills/engineering/plan/SKILL.md` and `templates/features-template.json` — contract authoring.
- `scripts/swarm-worktree.sh` — existing isolated worktree helper.

## Obligations (size L)

- Adds: parallel scheduling, serial verified integration, status events, and safe setup reuse, checked by `make test-harness`.
- Revises: O-14 for `/l-harness` configuration/status and O-15 for multi-worktree runtime while preserving existing gates.
- Retires: none.
