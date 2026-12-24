---
name: l-harness
description: "Size L workflow plus the autonomous harness loop, with two mandatory human gates."
disable-model-invocation: true
---

# /l-harness — Size L plus harness

One command for size **L** work that should grill, plan, run the autonomous
generator/evaluator loop, then stop for human merge. Keep exactly two
mandatory human gates: approve the feature contract, then approve the
diff. Do not change `/l`, `/harness`, `/s`, or `/m`.

On Windows, run helper commands in Git Bash.

If the user passed a task description, use it. Derive a lowercase slug for
`docs/specs/<task>.*`.

## Find the skill directory

| Install route | Typical `<skill-dir>` |
| --- | --- |
| Antigravity project (`install.sh --dest antigravity --project`) | `.agents/skills/l-harness` |
| Antigravity global | `~/.gemini/config/skills/l-harness` |
| Cursor project copy | `.cursor/skills/l-harness` |
| Claude Code project copy | `.claude/skills/l-harness` |
| Codex / Copilot / agents | `.agents/skills/l-harness` |
| Plugin | the plugin's `skills/engineering/l-harness` folder |

The helper is `<skill-dir>/scripts/run-l-harness.sh`. It finds the harness
runtime as sibling `../harness` or vendored `scripts/harness/`.

## Flow

Follow these steps in order. Call each named skill rather than skipping
ahead.

### 1. Size

Call the Skill tool with `size-task`. If the size is **S** or **M**, tell
the user and suggest `/s` or `/m`. **Stop** unless the user insists on
continuing with `/l-harness`.

### 2. Spec

Call the Skill tool with `grill-to-doc`. Interview one question at a time.
Write `docs/specs/<task>.md`. The user answers the questions.

### 3. Plan and contract

Call the Skill tool with `plan`. Write:

- `docs/specs/<task>.plan.md`
- `docs/specs/<task>.features.json` from
  [templates/features-template.json](../../../templates/features-template.json).
  Every feature starts with `"passes": false`. Each feature has concrete
  runnable `steps`.
- `docs/specs/<task>.state.md`

Call the Skill tool with `long-horizon-coding` when `docs/obligations.md`
exists.

### 4. Gate 1 — approve the contract

**Stop.** Show a summary table of `docs/specs/<task>.features.json`
(`id`, `description`, `steps`, `passes`). Ask the human to approve or
edit. Never proceed without explicit approval.

After approval, commit the contract files `docs/specs/<task>.*` on a work
branch.

### 5. Load config and run the harness

Load `.harness.env` from the project root. Allowed keys only:

`AGENT_CMD`, `EVAL_CMD`, `HARNESS_CHECK_CMD`, `MAX_LOOPS`, `MAX_STUCK`

If `.harness.env` is missing, create it from
[templates/harness.env.example](templates/harness.env.example), ensure
`.harness.env` is in `.gitignore`, then **Stop** and ask the user to fill
it. The file must never contain API keys; keys stay in the user's
environment.

Then run:

```bash
bash <skill-dir>/scripts/run-l-harness.sh <task>
```

The helper sources only the allowed keys, runs `harness.sh`, and on exit
2 or 3 performs at most one automatic retry on a new worktree. Exit 1 is
not retried. It prints a summary: final exit code, worktree path(s),
branch(es), still-failing feature ids, and the latest `EVAL FAIL` reasons
from `state.md` in the worktree.

### 6. After the helper

- **Exit 0:** run `/verify`, then `/independent-review` (max 2 rounds) on
  the harness worktree branch.
- **Exit 2 or 3 after retry:** **Stop.** Report stuck features. Suggest
  editing the features or finishing remaining work with `/implement`.
- **Exit 1:** **Stop.** Show the `ERROR:` line.

### 7. Gate 2 — human approval

**Stop.** Call the Skill tool with `human-approval`. The human reviews
the diff and merges by hand into their integration branch (`uat` is an
example). Never merge to `main` from this skill. Never auto-merge.

### 8. Compound

After the human approves, call the Skill tool with `compound`.

## Gates

Exactly two mandatory human stops: Gate 1 (feature contract) and Gate 2
(`/human-approval`). Do not compound until Gate 2 is approved.
