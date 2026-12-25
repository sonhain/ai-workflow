# State: parallel-harness

- Phase: implementation drafted; automated verification is partial; Gate 2 not reached.
- Branch: `harness/parallel-harness`.
- Baseline: `p3-gui-verify.harness-log.jsonl` unavailable in this workspace; setup, agent, evaluation, feature, and token totals are unmeasured.
- Codex CLI 0.163.0 rejected the old `--ask-for-approval` option; helper and skill docs now use `--sandbox read-only`.
- Doctor still fails because nested Codex cannot launch its shell runtime (`registered Core launch requires an installed app`). No generator/evaluator loop has run.
- `make verify` is unavailable because `make` is not on PATH. The l-harness helper test stops before assertions because Git Bash cannot create a symlink in `/tmp`.
- F1–F6 code is present. New fake-agent tests pass for concurrency, dependency order, file exclusion, merge conflict retry, rollback, parked failures, and `HARNESS_WORKERS=1`. `passes` remains false because the independent harness evaluator has not run.
- `python scripts/check-skills.py`, existing Ralph/evaluator tests, installer smoke tests, and `scripts/check-test-integrity.sh --base uat` pass.
- Full `make verify` is blocked by missing `make`. Existing Git Bash tests fail on temporary symlink/worktree behavior, and nested Codex shell launch is blocked by policy.
- Next: restore Codex headless shell launch, Git Bash symlink/worktree support, and `make`; run the doctor, harness, and `make verify` before independent review and Gate 2.

| Metric | Before | Target | After |
| --- | --- | --- | --- |
| Total elapsed | Unmeasured (pasted estimate ~80 min) | <= 40 min | Pending comparable run |
| Setup share | Unmeasured | < 10% | Pending |
| Agent share | Unmeasured | Observe | Pending |
| Evaluation share | Unmeasured | < 30% | Pending |
| Rounds per feature | Unmeasured | <= 2 | Pending |
| Total tokens | Unmeasured | <= 130% of baseline | Pending |
