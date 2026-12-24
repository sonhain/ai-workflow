---
name: harness
description: "Run the autonomous long-horizon coding loop with an independent evaluator for size L multi-feature work."
disable-model-invocation: true
---

# /harness — Autonomous long-horizon loop

Use this skill when size **L** work has several features and should run
unattended: a generator implements one failing feature per round, an
independent evaluator grades it, and the harness is the only writer of
`passes`.

On Windows, run the commands below in Git Bash.

## When to use

- Size L, multi-feature, or multi-session implementation.
- The spec and plan already exist and a human approved the plan.
- You want a Ralph-style loop with an evaluator that cannot edit the tree.

Stay on `/implement` for size S or M, or when a human is pairing on each
step.

## Prerequisites

1. `/grill-to-doc` wrote `docs/specs/<task>.md`.
2. `/plan` wrote `docs/specs/<task>.plan.md` and
   `docs/specs/<task>.features.json`. Every feature starts with
   `"passes": false`. Schema: [templates/features-template.json](../../../templates/features-template.json).
3. `docs/specs/<task>.state.md` exists (handoff / progress). Commit both
   contract files before starting.
4. The human approved the plan.

Feature objects keep `id`, `description`, `steps`, and `passes`.

## How to run

From the repository root, with API keys only in environment variables
(never in files or argv):

```bash
export TASK=<task>
export AGENT_CMD='...'
export EVAL_CMD='...'
bash scripts/harness/harness.sh "$TASK"
```

The entrypoint opens one isolated worktree through
`scripts/swarm-worktree.sh` (single worker), runs `scripts/harness/ralph-loop.mjs`,
and leaves the worktree in place. It never merges to `main` and never
deletes the worktree.

Prompts: [prompts/generator.md](prompts/generator.md) and
[prompts/evaluator.md](prompts/evaluator.md).

Claude Code generator:

```bash
AGENT_CMD='claude -p "$(cat skills/engineering/harness/prompts/generator.md)" --permission-mode acceptEdits'
```

Claude Code evaluator:

```bash
EVAL_CMD='claude -p "$(cat skills/engineering/harness/prompts/evaluator.md)" --permission-mode plan'
```

Codex CLI generator:

```bash
AGENT_CMD='codex exec "$(cat skills/engineering/harness/prompts/generator.md)"'
```

Codex CLI evaluator:

```bash
EVAL_CMD='codex exec "$(cat skills/engineering/harness/prompts/evaluator.md)"'
```

The generator must follow `/implement`: failing test first, production
code only, small commits, and the test-integrity rule. It must not edit
`passes`.

The evaluator is read-only. It runs `make verify` (or the project test
command), `scripts/check-test-integrity.sh` when present, and the
feature steps, then prints one final JSON line
`{"verdict":"PASS|FAIL","reason":"..."}` and exits 0.

Optional: `MAX_LOOPS` (default 5), `MAX_STUCK` (default 2). Both must be
positive integers.

No-LLM demo against the todo fixture:

```bash
bash scripts/harness/test-harness.sh
```

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | All features passing (`DONE`) |
| 1 | Error (invalid contract, dirty tree, generator flipped `passes`, evaluator error, missing env) |
| 2 | Max stuck: consecutive rounds with no new commit |
| 3 | Max loops reached with features still failing |

## After each exit code

- **0**: Review the leftover worktree diff and `git log`. Then run
  `/verify`, `/independent-review`, `/human-approval`, and `/compound`.
  A human merges. The harness never merges.
- **1**: Read the `ERROR:` line. Fix the contract, commit leftover
  files, or repair `AGENT_CMD` / `EVAL_CMD`. Do not flip `passes` by
  hand. Re-run after the tree is clean.
- **2**: The generator made no commit for `MAX_STUCK` rounds. Read
  `docs/specs/<task>.state.md` in the worktree, unblock the feature or
  raise `MAX_STUCK`, then re-run on a new worktree.
- **3**: Loops ran out while features still fail. Read the latest
  `EVAL FAIL` lines, continue with a fresh `/harness` run or finish
  remaining features with `/implement`.

## Gates after the loop

`/verify` must be green. Then `/independent-review` (max 2 rounds).
**`/human-approval` is mandatory.** Only after the human approves, run
`/compound`.

## Pruning

These layers stay:

- The git status gate, so a dirty tree or an evaluator that edits files
  cannot be marked passing.
- Human merge. The harness never merges to `main`.
- The independent evaluator, until seeded-bug runs prove it is
  unnecessary.
