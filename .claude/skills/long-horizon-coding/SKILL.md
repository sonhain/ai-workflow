---
name: long-horizon-coding
description: "Use when an agent continues work on code it wrote earlier."
version: 1.0.0
author: Hermes Agent (derived from arXiv:2612.21569)
license: MIT
platforms: [linux, macos, windows]
tags: [long-horizon, software-engineering, agents, obligations, regression, handoff]
category: software-development
related_skills: [coding-workflow, systematic-debugging, test-driven-development, requesting-code-review]
---

# Long-Horizon Coding (Continuing Projects)

Most agent benchmarks score one issue, throw the patch away, and start the next task from a clean snapshot. Real projects do not reset: **today's change is the starting state for tomorrow's request**. This skill turns that difference into concrete habits.

Source: *From Tasks to Projects: Long-Horizon Software Engineering Agents*, arXiv:2612.21569 (survey, 126 pp).

## When to Use

- Work spans more than one request or session on the same repository.
- The agent builds on its own earlier patches rather than on merged human code.
- A requirement changed and earlier work may now be wrong, stale, or in the way.
- Resuming after an interruption, context compaction, or handoff.
- Reporting project status ("is it done?") rather than a single task result.

## Core Model: The Obligation Record

| Term | Meaning here |
| --- | --- |
| Unit | One request submitted as a whole (issue, feature, release step). |
| Closure | The unit's result was checked and the next unit's starting state is settled. |
| Obligation | A behavior accepted earlier that later work must keep satisfying. |
| Active | Not retired or revised by a newer requirement. |
| Assessable | Some check (test, spec, script) can tell whether it still holds. |

Keep the record in the repo, not in chat: `docs/obligations.md` (with `docs/checkpoint.md` for handoff notes). One row per accepted behavior:

| id | introduced by | behavior | check | status | last verified |
| --- | --- | --- | --- | --- | --- |
| O-1 | PR #12 pagination | GET /items returns page + cursor | `pytest tests/test_items.py -k pagination` | active | 2026-12-20 |
| O-2 | PR #15 export | export traverses every page | `pytest tests/test_export.py` | active | — |
| O-3 | baseline | old clients get full list | `pytest tests/test_compat.py` | retired by O-4 | 2026-12-21 |

## Rules

1. **Write the obligation when the work is accepted, not when it is remembered.** If you cannot name the check that proves it, it is not an obligation yet — say so.
2. **Before claiming done, re-run every active obligation check**, not just the new unit's tests. Regression in earlier accepted behavior is invisible to a new-task-only suite.
3. **Change requirements explicitly, never implicitly.** A new request that revises or retires a behavior updates the record in the same commit: `revised by O-n` / `retired by O-n`. Silent staleness is the failure mode this record exists to stop.
4. **Report two numbers, not one.**
   - *Retained functionality* = active obligations still passing / active obligations with a check.
   - *Conformance* = currently required behaviors satisfied / all currently required behaviors (including ones never completed).
   - "All tests pass" answers neither question.
5. **Do not use conversation memory as project state.** Long transcripts and summaries do not recover the loss from building on your own code; summaries also go stale when an interface changes. Persist decisions, paths, and obligation state to files (`docs/obligations.md`, `docs/checkpoint.md`), and re-read them on resume.
6. **Checkpoint before any interruption** (context pressure, handoff, end of day): branch, what changed, obligation table state, failing checks, and exact next command in `docs/checkpoint.md`.
7. **Separate stages in the report.** Static review, build, packaging, load, runtime observation, and behavioral run are different claims. A build proves none of the later ones; a passing unit test proves nothing about a deployed service.
8. **Parallel agents only with isolated subtasks** and an integration check against the obligation record; shared interfaces need agreement plus verification.
9. **Never "fix" a red obligation by editing the test expectation** unless the requirement itself changed in this unit and the record says so.

## Workflow

1. **Read state first** — `docs/obligations.md`, `docs/checkpoint.md`, current branch, and the checks that were passing last time. Stale entries are marked, not trusted.
2. **Scope the unit** — which obligations does it touch, which does it add, which does it revise or retire? Name them before editing.
3. **Implement one real path end to end**, then the rest. No stubs that always pass.
4. **Verify** — new checks + all active obligation checks + `make verify` (or `pnpm verify`). Record exact commands and results; distinguish pre-existing failures from regressions.
5. **Update `docs/obligations.md` in the same commit** as the code change.
6. **Update `docs/checkpoint.md`** if the work does not finish in this session.

## Reporting Vocabulary

- Requested items: `complete` / `partial` / `missing`, each with a path or unit.
- Checks: `passed` / `failed` / `not run` / `blocked` / `not applicable`.
- Retained functionality and conformance as separate percentages with denominators.
- A chain counts as successful only when every stage passes; equal per-stage success can still mean zero finished chains (paper Fig. 12: 80% stage success vs 0% chain success on the same data).

## Pitfalls

- **Per-issue scoring.** Summing green units hides that the project no longer works.
- **Trusting a long context.** Keeping the earlier conversation did not close the gap (GPT-5.5: 49.0% sequential vs 47.4% with retained memory).
- **Summaries as truth.** A summary of "the API returns all records" is wrong the day pagination lands; regenerate it from the record.
- **Comparing against a clean reset.** Resetting to the reference before each request overstates agent performance (up to 20 pp in SWE-STEPS).
- **Stage success as project success.** See Fig. 12 above.
- **Benchmark-shaped work.** High scores on one suite can be adaptation to that suite; fresh tasks and reconstructed repos are the only partial check.

## Repository Notes

- Keep `docs/obligations.md` concise — one line per accepted behavior — and commit it alongside the code so the next session inherits it.
- Keep user-facing replies concise: what changed, checks run, and what is still not run.
