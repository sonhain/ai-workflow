# Obligation Record

> One row per accepted behavior. Update this file in the same commit as the
> code change. Mark `revised by O-n` or `retired by O-n` when a requirement
> changes. Before claiming done, re-run every `active` obligation check.
> Do not edit a red check's expectation unless the requirement itself
> changed and this record says so.

| id | introduced by | behavior | check | status | last verified |
| --- | --- | --- | --- | --- | --- |
| O-1 | initial ai-workflow | `make verify` is the shared local/CI gate | `make verify` | active | 2026-12-21 |
| O-2 | portable skills repo | every `SKILL.md` has valid frontmatter, a non-empty body, and valid relative links | `python3 scripts/check-skills.py` | active | 2026-12-21 |
| O-3 | portable skills repo | Bash installer can copy selected skills into a target project | `bash scripts/test-install.sh` | active | 2026-12-21 |
| O-4 | portable skills repo | promoted engineering and productivity skills remain installable, including `setup-matt-pocock-skills` | `bash scripts/install.sh --list` | active | 2026-12-21 |
| O-5 | portable skills repo | skills CLI discovers the promoted skill set from this repository | `npx skills@latest add . --list` (manual; network/`npx` not in `make verify`) | manual | 2026-12-31 |
| O-6 | plugin marketplace | Claude and Cursor plugin manifests list every promoted skill and resolve | `python3 scripts/check-skills.py` | active | 2026-12-21 |
| O-7 | canonical 0-7 workflow | Steps 0-7 each have a callable skill and the plugin manifests stay in sync | `python3 scripts/check-skills.py` | active | 2026-12-21 |
| O-8 | long-horizon touchpoints | size M/L steps record, check, and update obligations without a manual `/long-horizon-coding` call; size S skips that ceremony | `grep -q "revised by" skills/engineering/grill-to-doc/SKILL.md` | active | 2026-12-21 |
| O-9 | size shortcuts | `/s`, `/m`, `/l`, and `/l-harness` exist and plugin manifests list all 43 skills | `python3 scripts/check-skills.py` | active | 2026-12-24 |
| O-10 | antigravity plugin | Antigravity manifest is valid, versions stay in sync, and skills install to the Antigravity paths | `python3 scripts/check-skills.py && bash scripts/test-install.sh` | active | 2026-12-21 |
| O-11 | swarm orchestration | `/swarm` skill exists and `scripts/swarm-worktree.sh` can create, status, merge, and clean isolated worker worktrees | `bash scripts/test-swarm-worktree.sh` | active | 2026-12-21 |
| O-12 | test integrity | agents never edit, delete, skip, or weaken existing tests to force green; `scripts/check-test-integrity.sh` fails on those changes unless a human override is recorded | `bash scripts/check-test-integrity.sh && bash scripts/test-check-test-integrity.sh` | active | 2026-12-22 |
| O-13 | harness install | `/harness` runtime ships inside the skill folder so every install route can run the loop without cloning this repository | `bash scripts/test-install-harness.sh` | active | 2026-12-24 |
| O-14 | l-harness helper | `/l-harness` helper loads `.harness.env`, retries exit 2/3 once, supports `--auto` / `--status` / `--doctor` / `--resume-from`, and runs from an Antigravity project install | `bash skills/engineering/l-harness/scripts/test-run-l-harness.sh` | active | 2026-12-25 |
| O-15 | harness runtime | harness times out agent/eval commands through bash, records a jsonl log, sets up gitignored worktrees, and keeps existing harness tests green | `make test-harness` | active | 2026-12-25 |
| O-16 | l-harness-real-acceptance | `features.json` supports 3-tier verification (`unit`/`contract`/`acceptance`), `requires`, `needs_human`/`awaiting_human`, and mandatory `evidence`+`negative_check` for `integration`/`ui` features | `make test-harness` | active | 2026-12-25 |
