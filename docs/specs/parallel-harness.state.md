# State: parallel-harness

- Phase: Gate 1 approved; harness doctor blocked before first generator round.
- Branch: `harness/parallel-harness`.
- Baseline: `p3-gui-verify.harness-log.jsonl` unavailable in this workspace; setup, agent, evaluation, feature, and token totals are unmeasured.
- Codex CLI 0.163.0 rejected the old `--ask-for-approval` option; helper and skill docs now use `--sandbox read-only`.
- Doctor still fails because nested Codex cannot launch its shell runtime (`registered Core launch requires an installed app`). No generator/evaluator loop has run.
- `make verify` is unavailable because `make` is not on PATH. The l-harness helper test stops before assertions because Git Bash cannot create a symlink in `/tmp`.
- Next: repair the Codex shell runtime and Git Bash symlink capability, make `make` available, then run `bash skills/engineering/l-harness/scripts/run-l-harness.sh --doctor parallel-harness --agent codex` and the approved harness command.

| Metric | Before | Target | After |
| --- | --- | --- | --- |
| Total elapsed | Unmeasured (pasted estimate ~80 min) | <= 40 min | Pending comparable run |
| Setup share | Unmeasured | < 10% | Pending |
| Agent share | Unmeasured | Observe | Pending |
| Evaluation share | Unmeasured | < 30% | Pending |
| Rounds per feature | Unmeasured | <= 2 | Pending |
| Total tokens | Unmeasured | <= 130% of baseline | Pending |
