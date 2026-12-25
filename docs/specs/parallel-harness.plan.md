# Plan: parallel-harness

> Gate 1 approval is required before implementation.

## Assumptions and baseline

- The pasted plan is the functional scope for this repository. `hermes-build` UI work is recorded as an external follow-up.
- `docs/specs/p3-gui-verify.harness-log.jsonl` is absent here. Record measurements as unavailable until the log is supplied; never infer phase percentages from the quoted ~80 minutes.
- Keep old contracts sequential when `depends_on` or `files` is missing. Merge only into a harness review branch; Gate 2 remains a human merge.

## Tasks

### 1. Measure baseline and add repeatable reporting

- Files: `skills/engineering/harness/scripts/harness-log.mjs`, new measurement script, `docs/specs/parallel-harness.state.md`.
- Verify: a fixture JSONL reports phase and feature totals; missing log reports unavailable.

### 2. Validate and document scheduling contracts

- Files: `skills/engineering/harness/scripts/verify-contract.mjs`, `templates/features-template.json`, `skills/engineering/plan/SKILL.md`, `skills/engineering/l-harness/SKILL.md`.
- Verify: new contract tests reject unknown IDs, cycles, invalid files/priority and accept legacy contracts; Gate 1 shows dependency graph and concurrency table.

### 3. Add single-feature worker mode and focused generator context

- Files: `skills/engineering/harness/scripts/ralph-loop.mjs`, generator prompt and setup script.
- Verify: fake generator can only target `FEATURE_ID`, cannot change `passes`, and uses focused checks; evaluator still runs full checks.

### 4. Add safe dependency reuse

- Files: `skills/engineering/harness/scripts/setup-worktree.mjs` and new tests.
- Verify: unchanged lockfile reuses dependency data safely; changed lockfile or incompatible platform installs normally.

### 5. Implement scheduler and serial merge queue

- Files: new `skills/engineering/harness/scripts/scheduler.mjs`, `harness.sh`, `skills/engineering/l-harness/scripts/run-l-harness.sh`, env template and new tests.
- Verify: fake agent cases cover two independent workers, dependency order, overlapping files, conflict retry, merge verification rollback, parked feature, worker count 1, exit codes and budgets.

### 6. Add events and status output

- Files: scheduler, l-harness helper and new tests.
- Verify: events JSONL contains worker/feature state and merge/park events; `--status` prints a feature/worker/duration table.

### 7. Verify obligations and compare a real run when available

- Files: `docs/obligations.md`, `docs/specs/parallel-harness.state.md` and measurement table.
- Verify: `make verify` and `scripts/check-test-integrity.sh`; repeat `p3-gui-verify` only with its original inputs and log available.

## Done when

- [ ] Every task has a proving check.
- [ ] Gate 1 contract approved before code changes.
- [ ] Gate 2 reviews the verified harness branch before a human merge.
