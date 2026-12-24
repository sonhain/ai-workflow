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

## Find the skill directory

Runtime scripts live next to this file, in `<skill-dir>/scripts/`. After
any supported install route, use the copy that landed on disk. Do not
clone `ai-workflow` just to run `/harness`.

| Install route | Typical `<skill-dir>` |
| --- | --- |
| Antigravity project (`install.sh --dest antigravity --project`) | `.agents/skills/harness` |
| Antigravity global | `~/.gemini/config/skills/harness` |
| Cursor project copy | `.cursor/skills/harness` |
| Cursor global copy | `~/.cursor/skills/harness` |
| Claude Code project copy | `.claude/skills/harness` |
| Claude Code global copy | `~/.claude/skills/harness` |
| Codex / Copilot / agents | `.agents/skills/harness` or `~/.agents/skills/harness` |
| Cursor / Claude / Codex / Copilot / Antigravity plugin | the plugin's `skills/engineering/harness` folder |

If the path is unclear, search for `harness/SKILL.md` under the agent
skill or plugin directory.

Two ways to run:

1. **From the installed skill** (no extra copy):
   `bash <skill-dir>/scripts/harness.sh "$TASK"`
2. **Vendor into the project** so the team can commit the scripts:

```bash
bash <skill-dir>/scripts/install-into-project.sh --target .
bash scripts/harness/harness.sh "$TASK"
```

`install-into-project.sh` copies the runtime into
`<project>/scripts/harness/`. It is idempotent, prints each file it
writes, and refuses to overwrite a modified file unless `--force` is
passed.

This repository also keeps `scripts/harness/harness.sh` as a thin
wrapper around the skill copy, so repo-local docs still work.

## How to run

From the target repository, with API keys only in environment variables
(never in files or argv):

```bash
export TASK=<task>
export AGENT_CMD='...'
export EVAL_CMD='...'
bash <skill-dir>/scripts/harness.sh "$TASK"
```

The entrypoint opens one isolated worktree through the bundled
`<skill-dir>/scripts/worktree-helper.sh` (single worker), runs
`<skill-dir>/scripts/ralph-loop.mjs`, and leaves the worktree in place.
It never merges to `main` and never deletes the worktree. Scripts locate
siblings from their own path and operate on `TARGET_DIR` or the current
git toplevel.

Prompts: [prompts/generator.md](prompts/generator.md) and
[prompts/evaluator.md](prompts/evaluator.md). Read them from
`<skill-dir>/prompts/`.

Claude Code generator:

```bash
AGENT_CMD='claude -p "$(cat <skill-dir>/prompts/generator.md)" --permission-mode acceptEdits'
```

Claude Code evaluator:

```bash
EVAL_CMD='claude -p "$(cat <skill-dir>/prompts/evaluator.md)" --permission-mode plan'
```

Codex CLI generator:

```bash
AGENT_CMD='codex exec "$(cat <skill-dir>/prompts/generator.md)"'
```

Codex CLI evaluator:

```bash
EVAL_CMD='codex exec "$(cat <skill-dir>/prompts/evaluator.md)"'
```

The generator must follow `/implement`: failing test first, production
code only, small commits, and the test-integrity rule. It must not edit
`passes`.

The evaluator is read-only. It picks a project check command in this
order: `HARNESS_CHECK_CMD` if set, else `node verify.mjs` when that file
exists, else `make verify` only when `make` is on `PATH` and a Makefile
`verify` target exists, else `npm test` when `package.json` has a `test`
script, else skip with a note. It also runs
`scripts/check-test-integrity.sh` only when that file exists in the
project, then the feature steps, then prints one final JSON line
`{"verdict":"PASS|FAIL","reason":"..."}` and exits 0. Teams that want
the integrity checker in every clone can vendor
`scripts/check-test-integrity.sh` into the project; skip the check when
the file is absent. Set `HARNESS_CHECK_CMD` when the project uses a
command other than those defaults. The harness scripts themselves do
not call `make`.

Optional: `MAX_LOOPS` (default 5), `MAX_STUCK` (default 2). Both must be
positive integers.

No-LLM demo against the todo fixture (from this repository, or from an
installed skill that still contains `scripts/fixtures/`). The fixture
checks itself with `node verify.mjs` and does not require `make`:

```bash
bash <skill-dir>/scripts/test-harness.sh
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
