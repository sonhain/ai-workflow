# State: parallel-harness

- Phase: implementation complete on `harness/parallel-harness`; Gate 2 is human review of the PR into `uat`.
- Branch: `harness/parallel-harness`.
- Baseline: `p3-gui-verify.harness-log.jsonl` unavailable here; `measure-log.mjs` reports UNAVAILABLE and prints `ROUND_TIMEOUT_SEC` guidance from agent p90 when a log exists.
- Delivered: `depends_on`/`files`/`priority` contract + cycle checks; scheduler with workers, merge queue, parked failures, exit codes; `.harness/status.json` persistence + `--resume-from`; evaluate-first when `FEATURE_ID` is set; `HARNESS_REUSE_NODE_MODULES`; focused generator prompt; heartbeat via `HARNESS_HEARTBEAT_SEC` (default 300s) with immediate state-change lines; `--status` / events.jsonl; `--accept` + `acceptance.md`; config allowlist/template/SKILL docs; fake-agent tests wired into `make verify` and Windows CI.
- Next: human Gate 2 on the PR (`base: uat`); optional comparable `p3-gui-verify` rerun when its log is available.

| Metric | Before | Target | After |
| --- | --- | --- | --- |
| Total elapsed | Unmeasured (pasted estimate ~80 min) | <= 40 min | Pending comparable run |
| Setup share | Unmeasured | < 10% | Pending |
| Agent share | Unmeasured | Observe | Pending |
| Evaluation share | Unmeasured | < 30% | Pending |
| Rounds per feature | Unmeasured | <= 2 | Pending |
| Total tokens | Unmeasured | <= 130% of baseline | Pending |
