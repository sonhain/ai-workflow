---
name: long-horizon-coding
description: "Use when an agent continues work on code it wrote earlier, resumes after a handoff or context compact, or must keep previously accepted behavior working across sessions. Maintains a repo-tracked obligation record and reports retained functionality separately from conformance."
---

# Long-Horizon Coding

Most agent runs score one task, throw the patch away, and start the next
request from a clean snapshot. Real projects do not reset: today's change is
the starting state for tomorrow's request. This skill turns that difference
into habits the next session can inherit.

Paper notes: [references/from-tasks-to-projects.md](references/from-tasks-to-projects.md).

## When to use

- Work spans more than one request or session on the same repository.
- The agent builds on its own earlier patches rather than on merged human code.
- A requirement changed and earlier work may now be wrong, stale, or in the way.
- Resuming after an interruption, context compaction, or handoff.
- Reporting project status rather than a single task result.

## Obligation record

Keep the record in the repo, not in chat. Default path: `docs/obligations.md`.
Handoff notes: `docs/checkpoint.md`. One row per accepted behavior:

| id | introduced by | behavior | check | status | last verified |
| --- | --- | --- | --- | --- | --- |
| O-1 | PR #12 pagination | GET /items returns page + cursor | `pytest tests/test_items.py -k pagination` | active | 2026-12-20 |
| O-2 | PR #15 export | export traverses every page | `pytest tests/test_export.py` | active | |
| O-3 | baseline | old clients get full list | `pytest tests/test_compat.py` | retired by O-4 | 2026-12-21 |

| Term | Meaning here |
| --- | --- |
| Unit | One request submitted as a whole (issue, feature, release step). |
| Closure | The unit's result was checked and the next unit's starting state is settled. |
| Obligation | A behavior accepted earlier that later work must keep satisfying. |
| Active | Not retired or revised by a newer requirement. |
| Assessable | Some check (test, spec, script) can tell whether it still holds. |

If `docs/obligations.md` is missing, copy the starter table from this skill's
adopting-project template or create the table above before claiming done.

## Rules

1. **Write the obligation when the work is accepted, not when it is remembered.**
   If you cannot name the check that proves it, it is not an obligation yet.
2. **Before claiming done, re-run every active obligation check**, not just the
   new unit's tests. Regression in earlier accepted behavior is invisible to a
   new-task-only suite.
3. **Change requirements explicitly, never implicitly.** A new request that
   revises or retires a behavior updates the record in the same commit:
   `revised by O-n` / `retired by O-n`.
4. **Report two numbers, not one.**
   - *Retained functionality* = active obligations still passing / active
     obligations with a check.
   - *Conformance* = currently required behaviors satisfied / all currently
     required behaviors (including ones never completed).
   - "All tests pass" answers neither question.
5. **Do not use conversation memory as project state.** Persist decisions,
   paths, and obligation state to `docs/obligations.md` and
   `docs/checkpoint.md`, and re-read them on resume.
6. **Checkpoint before any interruption** (context pressure, handoff, end of
   day): branch, what changed, obligation table state, failing checks, and the
   exact next command in `docs/checkpoint.md`.
7. **Separate verification stages in the report.** Static/lint, build,
   unit/integration tests, and runtime observation are different claims. A
   build proves none of the later ones; a passing unit test proves nothing
   about a running service.
8. **Parallel agents only with isolated subtasks** and an integration check
   against the obligation record. Size L multi-feature work may run the
   autonomous loop with `/harness`; the evaluator stays independent and a
   human still merges.
9. **Never "fix" a red obligation by editing the test expectation.** Require
   **explicit human approval** before editing any existing test file or
   expectation. An agent-inferred spec or requirement change is not enough,
   even when the obligation record is updated.

## Workflow

1. **Read state first.** `docs/obligations.md`, `docs/checkpoint.md`, current
   branch, and the checks that were passing last time. Mark stale entries;
   do not trust them blindly.
2. **Scope the unit.** Which obligations does it touch, add, revise, or retire?
   Name them before editing.
3. **Implement one real path end to end**, then the rest. No stubs that always
   pass.
4. **Verify** in stages: new checks, then every active obligation check, then
   the project's verify command (`make verify`, `pnpm verify`, or the repo's
   equivalent). Record exact commands and results. Distinguish pre-existing
   failures from regressions.
5. **Update `docs/obligations.md` in the same commit** as the code change.
6. **Update `docs/checkpoint.md`** if the work does not finish in this session.

## Reporting vocabulary

- Requested items: `complete` / `partial` / `missing`, each with a path or unit.
- Checks: `passed` / `failed` / `not run` / `blocked` / `not applicable`.
- Retained functionality and conformance as separate ratios with denominators.
- A chain counts as successful only when every required stage passes.

## Portability

Keep paths relative to the repository root. Do not hardcode machine-specific
directories, VPS paths, or OS-only commands in the obligation record. Prefer
the project's own verify command so the same checks run on Windows, macOS,
and Linux.

## Pitfalls

- **Per-issue scoring.** Summing green units hides that the project no longer
  works.
- **Trusting a long context.** Conversation memory does not replace the record.
- **Summaries as truth.** A summary goes stale the day an interface changes;
  regenerate it from the record.
- **Comparing against a clean reset.** Resetting before each request overstates
  agent performance.
- **Stage success as project success.** Passing lint is not a finished chain.
