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
  runnable `steps`. With **2+ features**, the root must be
  `{"features":[...],"invariants":[...]}` with at least one invariant.
  Write each invariant's `test` now (Gate 1), before feature code exists —
  e.g. `timeoutMs` vs `retries*waitMs`. Keep `MANUAL:` / real-hardware
  checks in `acceptance_steps` with `needs_human: true`; do not put them
  in `HARNESS_MERGE_VERIFY_CMD`.
- `docs/specs/<task>.state.md`

Call the Skill tool with `long-horizon-coding` when `docs/obligations.md`
exists.

### 4. Gate 1 — approve the contract

Validate the contract first:

```bash
node <harness-skill-dir>/scripts/verify-contract.mjs docs/specs/<task>.features.json
```

Contracts with 2+ features must declare `invariants`. If validation fails,
fix it and re-run the checker. Do not ask for approval until it prints
`OK:`.

Right after `OK:`, generate the Mermaid overview (before asking for
approval) so the human can see dependencies, invariants, and the harness
lane at a glance:

```bash
bash <skill-dir>/scripts/run-l-harness.sh --diagram <task>
# or: bash <harness-skill-dir>/scripts/harness.sh <task> --diagram
# or: node <harness-skill-dir>/scripts/diagram.mjs <task>
```

That writes `docs/specs/<task>.flow.md` and prints the path. Re-run
`--diagram` any time (including mid-run) to refresh colours from
`.harness/status.json` when present.

**Stop.** Show a summary table of features (`id`, `description`, `steps`,
`passes`) **and** invariants (`id`, `features`, `test`), and point the
human at `docs/specs/<task>.flow.md`. Ask them to approve or edit. Never
proceed without explicit approval. The flow file already encodes
`depends_on` arrows, dashed invariant links, and `needs_human` styling;
for parallel contracts you may still add a short "can run alongside"
note from disjoint `files` globs.

After approval, commit the contract files `docs/specs/<task>.*` (including
`docs/specs/<task>.flow.md` and invariant test files under e.g.
`invariants/`) on a work branch.

### 5. Load config and run the harness

Load `.harness.env` from the project root. Allowed keys only:

`AGENT_CMD`, `EVAL_CMD`, `HARNESS_CHECK_CMD`, `MAX_LOOPS`, `MAX_STUCK`,
`ROUND_TIMEOUT_SEC`, `EVAL_TIMEOUT_SEC`, `MAX_TOTAL_MIN`,
`SETUP_TIMEOUT_SEC`, `HARNESS_SETUP_CMD`, `HARNESS_APP_CMD`,
`HARNESS_APP_URL`, `HARNESS_UI`, `HARNESS_USAGE_REGEX`, `HARNESS_AUTO`,
`HARNESS_AGENT`, `HARNESS_BASH`, `HARNESS_WORKERS`,
`HARNESS_FEATURE_MAX_FAILS`, `HARNESS_FEATURE_MAX_LOOPS`,
`HARNESS_MERGE_VERIFY_CMD`, `HARNESS_REUSE_NODE_MODULES`,
`HARNESS_HEARTBEAT_SEC`, `HARNESS_EVALUATE_FIRST`.

Parallel contracts use 2 workers by default (maximum 4), park a feature
after 2 failures, and allow 3 rounds per feature. The merge check defaults to
`HARNESS_CHECK_CMD`. Set `HARNESS_REUSE_NODE_MODULES=1` to copy dependency
data only when lockfiles match. `HARNESS_HEARTBEAT_SEC` defaults to 300
(5 minutes) for the periodic `[HH:MM] feature · phase · elapsed · worker N`
line; state changes (`feature_state`, merge, parked) still print immediately.
Parallel workers set `HARNESS_EVALUATE_FIRST=1` so automated tiers run before
the generator (set `0` to disable). The parallel scheduler runs only when
every feature declares `depends_on` and `files`; `--status` reads feature,
worker, state, and duration from `.harness/runs/<task>/events.jsonl`.

If `.harness.env` is missing, create it from
[templates/harness.env.example](templates/harness.env.example), ensure
`.harness.env` is in `.gitignore`, then **Stop** and ask the user to fill
it. The file must never contain API keys; keys stay in the user's
environment.

Before the first run:

```bash
bash <skill-dir>/scripts/run-l-harness.sh --doctor <task>
```

The host agent must pass its own identity so the harness spawns the same
CLI:

- Antigravity: `--agent agy`
- Claude Code: `--agent claude`
- Codex: `--agent codex`
- Cursor: `--agent cursor`

Resolution order: `--agent`, then `HARNESS_AGENT`, then exactly one
fallback marker: `CLAUDECODE=1` (official; the Claude IDE extension also
sets it), `CODEX_THREAD_ID`, or `ANTIGRAVITY_CONVERSATION_ID` (third-party;
`ANTIGRAVITY_AGENT` is IDE-only). Cursor markers are not used. If more
than one marker is set, the helper exits 1 and asks for `--agent`.
`--auto` fills `AGENT_CMD` and `EVAL_CMD` only when they are empty.

Then run exactly **one** foreground command and wait for it:

```bash
bash <skill-dir>/scripts/run-l-harness.sh <task> --auto --agent agy
```

Replace `agy` with the host agent. If `AGENT_CMD` / `EVAL_CMD` start
with a different CLI than the resolved agent, the helper exits 1 unless
`--allow-mixed-agents` is passed.

Do not poll with `ps`, `Get-Process`, or `ls` loops. Progress comes from
the script output and `docs/specs/<task>.harness-log.jsonl`. To check
progress, reuse the same command prefix:

```bash
bash <skill-dir>/scripts/run-l-harness.sh --status <task>
```

`--auto` (or `HARNESS_AUTO=1`) fills unset `AGENT_CMD` / `EVAL_CMD` from
`HARNESS_AGENT=claude|codex|agy` (default `claude`) using `$HARNESS_PROMPT`.
When this skill runs from Antigravity, set `HARNESS_AGENT=agy`.
It never skips Gate 1 or Gate 2. When `HARNESS_UI=1`, the evaluator
prompt is `evaluator-ui.md`.

The helper sources only the allowed keys, runs `harness.sh`, and on exit
2 or 3 performs at most one automatic retry. Parallel runs resume from the
previous integration branch (`--resume-from` / `HARNESS_RESUME_FROM`) and
skip `merged` / `awaiting_human` features via committed `.harness/status.json`.
Exit 1 and exit 4 are not retried. Exit 4 means `STOPPED: time budget`.
After automated work, `docs/specs/<task>.acceptance.md` lists `MANUAL:`
steps for `awaiting_human` features. A human marks them done with:

```bash
bash <skill-dir>/scripts/run-l-harness.sh --accept <id,id> <task>
```

`--accept` refuses to run inside a worker/generator environment.

After a parallel run, remove merged feature worktrees with
`--cleanup <runId>` (optional `--dry-run`, `--include-integration`). See
`/harness` cleanup docs for the keep/remove rules.

The helper prints a summary: final exit code, worktree path(s), branch(es),
still-failing feature ids, the latest `EVAL FAIL` / `EVAL TIMEOUT` reasons,
and the harness log summary.

### 6. After the helper

- **Exit 0:** run `/verify`, then `/independent-review` (max 2 rounds) on
  the harness worktree branch.
- **Exit 2 or 3 after retry:** **Stop.** Report stuck features. Suggest
  editing the features or finishing remaining work with `/implement`.
- **Exit 4:** **Stop.** Treat it like exit 3, with no automatic retry.
- **Exit 1:** **Stop.** Show the `ERROR:` line.

## Run unattended

`--auto` only fills generator/evaluator commands. The human still
approves `features.json` and still merges by hand.

Antigravity App: Settings > Permissions > Permission Preset **Auto**
(recommended: safe reversible commands run, risky ones pause). Override
one project under Settings > Projects, or pick a preset in the
conversation permissions picker. Optionally allow-list:

- `bash .agents/skills/l-harness/scripts/run-l-harness.sh`
- `bash ./.agents/skills/l-harness/scripts/run-l-harness.sh`
- `.agents/skills/l-harness/scripts/run-l-harness.sh`
- `.\.agents\skills\l-harness\scripts\run-l-harness.sh`

On current Antigravity builds, POSIX allow rules prefix-match, while
Windows PowerShell often needs an exact or `regex:` rule. Add the
variants above because the agent may invoke the helper differently.
**Turbo** means no restrictions and is not recommended on a personal
machine.

Older Antigravity IDE builds: Terminal command auto execution =
Request Review plus the Allow list, or Always Proceed (high risk).

### 7. Gate 2 — human approval

**Stop.** Call the Skill tool with `human-approval`. The human reviews
the diff and merges by hand into their integration branch (`uat` is an
example). Never merge to `main` from this skill. Never auto-merge.

### 8. Compound

After the human approves, call the Skill tool with `compound`.

## Gates

Exactly two mandatory human stops: Gate 1 (feature contract) and Gate 2
(`/human-approval`). Do not compound until Gate 2 is approved.
