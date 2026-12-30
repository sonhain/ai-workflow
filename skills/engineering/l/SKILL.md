---
name: l
description: "Size L shortcut: gated Steps 1-7 with phases, state, and obligations."
disable-model-invocation: true
---

# /l — Size L

Multi-hour or multi-day work, or a change that touches auth, money, data,
or multiple modules. Same gated Steps 1-7 as `/m`, plus the rules below.

If the user passed a task slug, use it. To resume, run `/l <task>` and
read `docs/specs/<task>.state.md` first when it exists.

## Always

- Call the Skill tool with `long-horizon-coding`.
- Read `docs/obligations.md` when present. Record adds, `revised by`, and
  `retired by` in `docs/specs/<task>.md` before coding.
- On verify, re-run active obligation checks and report Retained
  functionality and Conformance with denominators.
- After a test fails, fix production code only. Never edit, delete, skip,
  or weaken an existing test to make it pass. Changing an existing test
  expectation requires **explicit human approval**, not an agent-inferred
  spec change.

## Step 3 phases

Split implementation into phases. At the end of each phase, write
`docs/specs/<task>.state.md` with done, remaining, and decisions. Then
tell the user to open a fresh chat and run `/l <task>` to resume the next
phase from that state file.

When Step 3 has 2 or more independent parallel tracks or phases with
disjoint file ownership, `/swarm` is the parallel execution option.
Run it before `/verify`. The coordinator still owns integration and the
single verify gate.

When `docs/specs/<task>.features.json` exists and the work is
multi-feature, run `/harness` for the autonomous generator/evaluator
loop instead of a single `/implement` pass. Review the leftover
worktree; never merge from the harness.

Ralph Loop is allowed only for well-tested, low-risk mechanical subtasks
(bulk migrations, adding tests, mechanical refactors).

## Gates

Pause at the same gates as `/m`: testable spec, approved plan, green
verify, independent review (max 2 rounds). **Step 6 human approval is
mandatory** before Step 7. Do not compound until the human approves.
