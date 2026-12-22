---
name: ask-workflow
description: Ask which skill or flow fits your situation. A router over the canonical 0-7 hybrid coding workflow.
disable-model-invocation: true
---

# Ask Workflow

You do not remember every skill, so ask.

Before stating what a skill does or recommending a step be skipped, read
that skill's `SKILL.md`. The summaries here are for orientation only.

The **canonical primary workflow** is the hybrid 0-7 flow. Imported
`mattpocock/skills` remain composable building blocks.

## Canonical flow: Steps 0-7

0. **`/size-task`**: 30-second triage. S = `3 -> 4 -> 7`. M =
   `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7`. L = M plus
   `docs/specs/<task>.state.md` and `/long-horizon-coding`.
1. **`/grill-to-doc`**: one question at a time, then
   `docs/specs/<task>.md`. Gate: every acceptance criterion maps to a test.
2. **`/plan`**: Plan Mode, save `docs/specs/<task>.plan.md`. Gate: human
   approves the plan.
3. **`/implement`**: dedicated branch or worktree, failing test first,
   small commits. Size L writes `docs/specs/<task>.state.md`. Uses `/tdd`.
4. **`/verify`**: `make verify` or `pnpm verify`. Gate: must be green.
5. **`/independent-review`**: fresh session, spec + committed and
   uncommitted diff vs `main`, six criteria (including test integrity),
   no code edits, max 2 rounds.
6. **`/human-approval`**: human reads the diff and runs the main flow.
   Mandatory for money, auth/permissions, or real data.
7. **`/compound`**: at most 3 verifiable lessons; update or delete the spec.

## Building blocks

Keep using these when the task needs them:

- `/grill-with-docs`, `/grill-me`, `/grilling`, `/domain-modeling`
- `/to-spec`, `/to-tickets`, `/implement-spec`, `/wayfinder`
- `/tdd`, `/code-review`, `/diagnosing-bugs`, `/prototype`, `/research`
- `/swarm` when the user wants multi-agent parallel work: parallel
  build, research, review, or competing approaches
- `/retro` for environment improvements after `/compound` or instead of a
  rule when the fix is a check or navigation pointer
- `/long-horizon-coding` for obligations and multi-session work
- `/setup-ai-workflow` once per repo

## Precondition

**`/setup-ai-workflow`**: run once per repo before the first engineering
flow.
