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

### Contract shape

Contracts with **2+ features** must be an object:

```json
{
  "features": [ /* feature objects */ ],
  "invariants": [
    {
      "id": "retry-within-timeout",
      "description": "total call time incl. retries <= timeoutMs",
      "features": ["F1", "F2"],
      "test": "node invariants/retry-within-timeout.mjs"
    }
  ]
}
```

`invariants` are **mandatory** when there are 2 or more features
(`verify-contract.mjs` fails otherwise). Each invariant names ≥2 feature
ids and a `test` command run from the integration worktree. Write those
tests at Gate 1 (before feature code exists); they should fail until the
named features are present. Lesson from DeepSWE-Pro: features can each
pass their own tests and merge with no git conflict, yet together break a
shared constraint (e.g. F1 sets `timeoutMs=5000`, F2 retries 3× with
2000ms waits → 6000ms > timeout).

A single-feature contract may still be a top-level feature array.

Feature objects keep `id`, `description`, `steps`, and `passes`.
Optional `depends_on` and `files` enable parallel scheduling when declared
on every feature; optional positive `priority` orders ready work. Missing
scheduling fields retain the original sequential loop. Passing workers are
merged serially into a review branch and each merge runs
`HARNESS_MERGE_VERIFY_CMD` or `HARNESS_CHECK_CMD`, then every invariant
whose named features are all on integration (`merged` or
`awaiting_human`). A failing invariant rolls back that merge only.
`HARNESS_HEARTBEAT_SEC` (default 300) controls the periodic progress line;
feature/merge/parked state changes still print immediately.

### awaiting_human and merge verify

A worker that finishes as `awaiting_human` (`needs_human: true` / `MANUAL:`
steps) is **terminal for scheduling** only after it **passes the same
automated merge verify** as any other feature (no soft verify). Keep
human-only checks out of `HARNESS_MERGE_VERIFY_CMD`: mark them with
`MANUAL:` steps and/or `needs_human: true` / `acceptance_steps` — the
evaluator records `EVAL AWAITING_HUMAN` and the merge check must stay
fully automated. If merge verify or a ready invariant fails, the feature
is rolled back and follows the normal failed path (retry/park) with the
reason in events/status. After a successful await merge, status is
`awaiting_human`, the feature is listed in
`docs/specs/<task>.acceptance.md`, and the scheduler never starts another
worker for it. **Dependents do not run** until a human `--accept`s the
feature (state must become `merged`).

In **serial** mode, invariants whose features all have `passes: true` run
after each successful evaluate (parallel workers leave invariants to the
merge step). Optional `ui_steps` is an array of `{action, ...}` objects
for the UI evaluator.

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

## Flow diagram (`--diagram`)

After the contract validates, generate a Mermaid overview for humans:

```bash
bash <skill-dir>/scripts/harness.sh "$TASK" --diagram
# same via /l-harness:
bash <l-harness-skill-dir>/scripts/run-l-harness.sh --diagram "$TASK"
node <skill-dir>/scripts/diagram.mjs "$TASK"
```

Writes `docs/specs/<task>.flow.md` and prints that path. The diagram
includes one node per feature (id + short description), solid
`depends_on` arrows (serial contracts chain by order), dashed invariant
links labelled with invariant id/description, distinct styling for
`needs_human` / `MANUAL:` features, and a harness-flow lane
(Gate 1 → parallel run → merge queue + verify + invariants → Gate 2 →
merge to uat → `/compound` → `--cleanup`). When `.harness/status.json`
exists (repo root or newest matching integration worktree), feature
nodes are coloured by live state and the current harness stage is
highlighted, with a legend. Descriptions escape Mermaid-unsafe
characters so GitHub can render the file. Gate 1 must generate this
file right after `verify-contract` prints `OK:` (before human approval);
`--diagram` regenerates it at any time.

## How to run

From the target repository, with API keys only in environment variables
(never in files or argv):

```bash
export TASK=<task>
export AGENT_CMD='...'
export EVAL_CMD='...'
bash <skill-dir>/scripts/harness.sh "$TASK" --agent agy
```

Pass `--agent agy|claude|codex|cursor` for the host that is running the skill.
Antigravity uses `agy`, Claude Code uses `claude`, Codex uses `codex`,
Cursor uses `cursor`. Without `--agent`, the harness reads `HARNESS_AGENT`,
then exactly one parent marker: `CLAUDECODE=1`, `CODEX_THREAD_ID`, or
`ANTIGRAVITY_CONVERSATION_ID`. Cursor markers are ignored. If more than one
marker is set, the harness exits 1 and asks for `--agent`.

The entrypoint opens one isolated worktree through the bundled
`<skill-dir>/scripts/worktree-helper.sh` (single worker), runs
`<skill-dir>/scripts/ralph-loop.mjs`, and leaves the worktree in place.
It never merges to `main` and never deletes the worktree. Scripts locate
siblings from their own path and operate on `TARGET_DIR` or the current
git toplevel.

Prompts: [prompts/generator.md](prompts/generator.md),
[prompts/evaluator.md](prompts/evaluator.md), and
[prompts/evaluator-ui.md](prompts/evaluator-ui.md). The harness resolves
`<skill-dir>` to an absolute path in the main checkout, exports
`HARNESS_SKILL_DIR`, `HARNESS_PROMPT_FILE`, and `HARNESS_PROMPT`, and
runs `AGENT_CMD` / `EVAL_CMD` through bash. Do not rely on
`$(cat .agents/...)` inside a worktree: `.agents/` is often gitignored.

Claude Code generator:

```bash
AGENT_CMD='claude -p "$HARNESS_PROMPT" --permission-mode auto'
```

Claude Code evaluator:

```bash
EVAL_CMD='claude -p "$HARNESS_PROMPT" --permission-mode plan'
```

`--permission-mode auto` lets a classifier review unattended generator
actions. `acceptEdits` still prompts for shell commands such as
`npm test`. Do not use `bypassPermissions` unless the run is inside an
isolated container or VM. The evaluator stays read-only through the
prompt and the git gate; `plan` or `auto` are both acceptable.

Codex CLI generator:

```bash
AGENT_CMD='codex exec --sandbox workspace-write --approve-for-me "$HARNESS_PROMPT"'
```

Codex CLI evaluator:

```bash
EVAL_CMD='codex exec --sandbox read-only "$HARNESS_PROMPT"'
```

`codex exec` defaults to a read-only sandbox. `--full-auto` is no longer
supported. The UI evaluator starts a dev server and browser, so Codex
may need `--sandbox workspace-write` for that prompt. `--yolo` and
`danger-full-access` belong only in hardened environments.

Antigravity CLI generator:

```bash
AGENT_CMD='agy -p "$HARNESS_PROMPT" --sandbox --settings "$HARNESS_AGY_SETTINGS" --output-format json --print-timeout 15m'
```

Antigravity CLI evaluator:

```bash
EVAL_CMD='agy -p "$HARNESS_PROMPT" --sandbox --settings "$HARNESS_AGY_EVAL_SETTINGS" --output-format json --print-timeout 10m'
```

Official headless docs: `agy -p` uses cached credentials and exits with
`authentication required` when a non-interactive run is not signed in.
Do not pass `--mode auto`: some accounts cannot use it, and headless
mode then auto-denies shell commands. The harness writes a session-only
settings file and passes it with `--settings` (see
[CLI reference](https://antigravity.google/docs/cli/reference/) and
[headless permissions](https://antigravity.google/docs/cli/headless/)).
The file allows only `command(git)`, `command(node)`, the package
manager, and `HARNESS_CHECK_CMD`. The evaluator settings allow
`git status`, `git diff`, `git log`, `git show`,
`bash scripts/check-test-integrity.sh`, `npx`, and those check commands.
Both settings allow file reads inside the current harness worktree.
Do not add `--dangerously-skip-permissions` unless the run is isolated. Headless approval failures are soft-denied and still exit
0, so the harness git gate and verdict JSON remain required. When
`HARNESS_UI=1`, the UI evaluator may need `--mode auto` because it
starts a dev server. If `--output-format json` is set, the harness reads
usage from the envelope and extracts the verdict from `response`.

Cursor CLI generator (`cursor-agent`, or `agent` if that is the only name on PATH):

```bash
AGENT_CMD='cursor-agent -p --force --trust "$HARNESS_PROMPT"'
```

Cursor CLI evaluator:

```bash
EVAL_CMD='cursor-agent -p --mode ask --trust "$HARNESS_PROMPT"'
```

Print mode without `--force` only proposes changes. The evaluator must not
pass `--force`. `--mode ask` is the read-only mode. A team admin can turn
on Disable CLI headless mode; `--doctor` treats that smoke-test failure as
an error and says so.

Auth checks run before the worktree is created: `claude auth status`
(exit 0 logged in, 1 not), `codex login status` (exit 0 logged in), and
`cursor-agent status` (informational; the exit code is not published).
Antigravity has no confirmed status command, so the harness prints
`auth: unverified` and relies on the headless smoke test.

When spawning a child agent, the harness strips `ANTIGRAVITY_*` except
auth-related names, and unsets `CLAUDECODE`. Set `HARNESS_STRIP_NESTED=0`
to keep the parent environment. An empty `agy` stdout and stderr is
`ERROR: agent produced no output`.

When this workflow runs from Antigravity, prefer `HARNESS_AGENT=agy`.

Usage: Claude Code `--output-format json` includes `usage` and
`total_cost_usd`. Codex `codex exec --json` writes a final
`turn.completed` event with `usage.input_tokens` and
`usage.output_tokens`; cost is not parsed. Antigravity
`--output-format json` returns `usage.input_tokens` and
`usage.output_tokens`; cost is not parsed. Missing usage never fails
the run. Optional `HARNESS_USAGE_REGEX` can extract a custom line.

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

Optional positive integers: `MAX_LOOPS` (serial default 5; parallel
default `2 × feature count` when unset), `MAX_STUCK`
(default 2), `ROUND_TIMEOUT_SEC` (default 900), `EVAL_TIMEOUT_SEC`
(default 600), `SETUP_TIMEOUT_SEC` (default 600), and `MAX_TOTAL_MIN`
(wall-clock budget for the whole loop). Tests may set `MAX_TOTAL_SEC`
as an internal override.

In **parallel** mode, `MAX_LOOPS` caps the total number of **agent
rounds across all workers**, not “features to finish”. Setting
`MAX_LOOPS=5` with 10 pending features often stops after ~5 implemented
features with exit 3. `--doctor` and the scheduler start banner warn when
`MAX_LOOPS` is below the pending feature count.

A timed-out agent round is a non-progress round: the harness logs it,
discards uncommitted files in the harness worktree only, counts it
toward `stuck`, and continues. A timed-out evaluator records
`EVAL TIMEOUT <id>` and counts as FAIL.

After the worktree is created, the harness runs `HARNESS_SETUP_CMD`
once. If that key is unset it auto-detects `pnpm-lock.yaml` →
`pnpm install --frozen-lockfile --prefer-offline`, `package-lock.json`
→ `npm ci --prefer-offline`, `yarn.lock` →
`yarn install --frozen-lockfile`, otherwise it skips. Setup failure
exits 1.

Each agent round and evaluation appends one JSON line to
`docs/specs/<task>.harness-log.jsonl` and commits that file on the
worktree branch. At the end the harness prints a summary of rounds,
evals, PASS/FAIL, timeouts, duration, tokens, cost, and the log path.

### Cleanup leftover worktrees

After a parallel run, remove merged feature worktrees (never the
integration worktree by default):

```bash
node <skill-dir>/scripts/cleanup-worktrees.mjs <runId>
# or: bash <l-harness-skill-dir>/scripts/run-l-harness.sh --cleanup <runId>
```

`<runId>` is the directory name under `.worktrees/` (printed as part of
the worktree path). A worker is removed only when its feature is
`merged`, the worktree is clean, and every commit is reachable from the
integration branch. Dirty trees, parked / awaiting_human / unfinished
features, and unmerged commits are kept with a reason. Uses
`git worktree remove` then `git worktree prune` (no `rm -rf`, no
`--force`, no `branch -D`). `--dry-run` prints actions only.
`--include-integration` also removes the integration worktree when it is
clean and its branch is merged into `--base` (default `HEAD`).

When `HARNESS_UI=1`, use `evaluator-ui.md`. Set `HARNESS_APP_CMD` and
`HARNESS_APP_URL`. React/Vite example: `npm run dev -- --port 5173` and
`http://127.0.0.1:5173`. Angular example: `npx ng serve --port 4200`
and `http://127.0.0.1:4200`. The helper
`scripts/ui-check.mjs` starts the app, polls the URL, runs Playwright
from the project's `node_modules`, and never installs browsers.

No-LLM demo against the todo fixture (from this repository, or from an
installed skill that still contains `scripts/fixtures/`). The fixture
checks itself with `node verify.mjs` and does not require `make`:

```bash
bash <skill-dir>/scripts/test-harness.sh
```

## Exit codes

Serial loop (`ralph-loop.mjs`, contracts without `depends_on`+`files`):

| Code | Meaning |
| --- | --- |
| 0 | All features passing (`DONE`) |
| 1 | Error (invalid contract, dirty tree, generator flipped `passes`, evaluator error, missing env) |
| 2 | Max stuck: consecutive rounds with no new commit |
| 3 | Max loops reached with features still failing |
| 4 | Wall-clock budget exhausted (`STOPPED: time budget`) |

Parallel scheduler (`scheduler.mjs`, every feature declares `depends_on` and `files`):

| Code | Meaning |
| --- | --- |
| 0 | Done: every feature is `merged` or `awaiting_human` |
| 1 | Error (invalid contract, dirty tree, missing env, merge lock timeout) |
| 2 | At least one feature is `parked` (hit `HARNESS_FEATURE_MAX_FAILS`) |
| 3 | Unfinished features remain (budget/loops/idle stop without parking) |
| 4 | Wall-clock budget exhausted |

## After each exit code

- **0**: Review the leftover worktree diff and `git log`. Then run
  `/verify`, `/independent-review`, `/human-approval`, and `/compound`.
  A human merges. The harness never merges to `main`. For parallel runs,
  resolve any `awaiting_human` items via `--accept` first.
- **1**: Read the `ERROR:` line. Fix the contract, commit leftover
  files, or repair `AGENT_CMD` / `EVAL_CMD`. Do not flip `passes` by
  hand. Re-run after the tree is clean.
- **2 (serial)**: The generator made no commit for `MAX_STUCK` rounds. Read
  `docs/specs/<task>.state.md` in the worktree, unblock the feature or
  raise `MAX_STUCK`, then re-run on a new worktree.
- **2 (parallel)**: One or more features are parked. Inspect events and
  status, then resume with `--resume-from` after fixing the cause.
- **3 (serial)**: Loops ran out while features still fail. Read the latest
  `EVAL FAIL` lines, continue with a fresh `/harness` run or finish
  remaining features with `/implement`.
- **3 (parallel)**: Features are still pending/running when the scheduler
  stops. Resume from the integration branch or finish with `/implement`.
- **4**: The `MAX_TOTAL_MIN` budget ran out. Read the summary and log,
  then start a fresh run or finish remaining features with `/implement`.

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
