# AI Workflow Skills

A portable, reusable Agent Skills repository for daily engineering work.
Install it as a plugin (auto-updating) or copy the skill files into any
project and use it with Cursor, Claude Code, Codex, GitHub Copilot,
Google Antigravity, and other Agent Skills-compatible tools.

## Quick start

Type one letter. The shortcut runs the right Steps 0-7 path:

| Command | Size | Path |
| --- | --- | --- |
| **`/s`** | Small bug fix, minor UI tweak, under 30 minutes | Step 3 → 4 → 7 |
| **`/m`** | Normal feature, 1-3 hours | Steps 1 → 7, pause at each gate |
| **`/l`** | Multi-hour/multi-day, or auth, money, data, multiple modules | Same as `/m`, plus phases, `docs/specs/<task>.state.md`, and obligations |
| **`/l-harness`** | Size L multi-feature work that should run the harness loop | Size L grill/plan, harness loop, then `/verify` and review. Two human gates: approve `features.json`, then merge by hand |

Resume a size M or L task by running `/m <task>` or `/l <task>` in a fresh
chat. `/size-task` still classifies the work and points at `/s`, `/m`, or
`/l`. Use `/l-harness` when size L work should continue into the autonomous
harness loop.

This repo unifies:

- The canonical **hybrid AI coding workflow (Steps 0-7)**
- The full promoted skill set from
  [mattpocock/skills](https://github.com/mattpocock/skills) (MIT), kept as
  composable building blocks
- Long-horizon continuity so later sessions inherit accepted behavior

## Canonical workflow: Steps 0-7

Lightweight spec-driven work, plus Explore / Plan / Code / Independent
Review, plus Compound Engineering. Use phase state files and a Ralph Loop
only for long tasks. Use Superpowers-style TDD for higher-risk work.

### Step 0: Triage / Size Task (30 seconds) — `/size-task`

| Size | When | Steps |
| --- | --- | --- |
| **S** | Small bug fix, minor UI change, under 30 minutes | `3 -> 4 -> 7` |
| **M** | Normal feature, 1-3 hours | `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7` |
| **L** | Multi-hour/multi-day, or touches auth, money, data, or multiple modules | Same as M, plus `docs/specs/<task>.state.md` in Step 3 and `docs/obligations.md` via `/long-horizon-coding` |

### Step 1: Grill-to-doc — `/grill-to-doc`

Interview one question at a time until no ambiguity remains. Write a
one-page spec to `docs/specs/<task>.md`: goal, out of scope, testable
acceptance criteria, risks, related files/modules. No code yet.

**Gate:** every acceptance criterion must translate into a concrete test.

### Step 2: Plan — `/plan`

Use Plan Mode. Read the spec and relevant code. Break into 5-30 minute
tasks, each naming files to modify and the test that proves completion.
Save `docs/specs/<task>.plan.md`. No code yet.

**Gate:** human reviews and approves the plan.

### Step 3: Test-first + Implement — `/implement`

Work on a dedicated branch, or a git worktree for parallel tasks. Write a
failing test first, fix the production code until green, make small
commits. Never edit an existing test to make it pass. If something is not
in the spec, stop and ask.

**Size L extras:**

1. Split into phases. At the end of each phase, write
   `docs/specs/<task>.state.md` (done, left, decisions), then start a fresh
   chat that reads that state file.
2. Use a Ralph Loop only for well-tested, low-risk mechanical work.

### Step 4: Automated Verify — `/verify`

Run lint, typecheck, full tests, and build behind one command:
`make verify` or `pnpm verify`.

**Gate:** must be green before Step 5.

### Step 5: Independent Review — `/independent-review`

Fresh session or subagent with no prior coding chat history. Inputs: the
spec, committed changes (`git diff main...HEAD`), and uncommitted or
untracked work (`git diff main`, working tree, untracked files). Check:

1. Every acceptance criterion has a test
2. No out-of-scope changes
3. Logic bugs, edge cases, error handling
4. Security (auth/permissions, input validation, data exposure)
5. Regressions in related modules
6. Test integrity (no existing test files modified, deleted, renamed,
   skipped, or weakened without explicit human approval)

List issues by severity with file and line. Do not edit code. Hand findings
back, then re-run Step 4. Maximum 2 review rounds.

### Step 6: Final Human Approval — `/human-approval`

Human reads the diff and manually runs the main flow in dev. Mandatory for
money, permissions/auth, or real data.

### Step 7: Compound — `/compound`

Review the session. Propose **at most 3** concrete, verifiable rules for
`CLAUDE.md` (or rules/skills). Update the spec to match the code, or delete
it. Add at most 3 lines per session. Review `CLAUDE.md` monthly and prune
stale rules.

### File conventions

| File | Step |
| --- | --- |
| `docs/specs/<task>.md` | 1 |
| `docs/specs/<task>.plan.md` | 2 |
| `docs/specs/<task>.state.md` | 3, size L |
| `docs/obligations.md` | L / multi-session |
| `docs/checkpoint.md` | handoff |

### Example prompts

```text
/size-task Add supervisor read access to reports
/grill-to-doc Add supervisor read access to reports
/plan
/implement
/verify
/independent-review
/human-approval
/compound
```

Imported skills such as `/grill-with-docs`, `/tdd`, `/code-review`,
`/to-spec`, and `/long-horizon-coding` remain available as building blocks.

## Swarm multi-agent orchestration — `/swarm`

Use `/swarm` when work splits across independent tracks, research
questions, review lenses, or competing designs. The coordinator owns
integration. Workers stay inside a declared scope.

| Mode | When | Isolation |
| --- | --- | --- |
| Parallel Build | Independent modules with disjoint file ownership | One git worktree per worker |
| Parallel Research | Read-only exploration of subsystems or docs | No worktree |
| Parallel Review | Independent lenses: spec, security, architecture, tests | No worktree |
| Competing Approaches | 2-3 workers solve the same hard problem | One git worktree per worker |

Default fan-out is 2-4 workers. Declare file ownership before a Parallel
Build. Workers never merge to `main`, never push, and never skip tests.
The coordinator merges, updates `docs/specs/<task>.state.md` and
`docs/obligations.md` when those files apply, then runs `/verify`.

Size L tasks with 2+ independent parallel tracks should consider `/swarm`
before `/verify`.

## Test Integrity & Anti-Tampering Guards

After a test fails, agents must fix **production code** only. They must
never edit, delete, skip (`.skip` / `.only` / `xit` / `xdescribe`), or
weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`,
`*.spec.*`, `*_test.*`, snapshots) to make it pass. If an existing test
looks wrong, the agent stops, reports the failing output, and waits for
**explicit human approval**. This rule applies to every size, including S,
and is not gated on `docs/obligations.md`.

Brand-new test files are allowed so TDD can still write a failing test
first.

### Checker

```bash
scripts/check-test-integrity.sh
scripts/check-test-integrity.sh --base main
scripts/check-test-integrity.sh --allow-file tests/foo.test.js
```

The checker compares the working tree and commits against a base ref
(default: `git merge-base` of `main` and `HEAD`, or `HEAD` when already on
`main`). It fails if an existing tracked test file was modified, deleted,
or renamed, or if the diff adds skip/only markers or removes
`assert`/`expect` lines. Human overrides, all logged:

- `--allow-file <path>`
- `.ai/test-edit-approved` (one path per line)
- `ALLOW_TEST_EDIT=1`

`make verify` in this repository runs the checker and
`scripts/test-check-test-integrity.sh`.

### OS-level lock

```bash
scripts/test-lock.sh lock tests
scripts/test-lock.sh status tests
scripts/test-lock.sh unlock tests
```

On Unix this uses `chmod -R a-w`. On Windows, for users such as Sơn:

```powershell
powershell -File scripts/test-lock.ps1 lock tests
attrib +R /S /D tests\*
# unlock:
powershell -File scripts/test-lock.ps1 unlock tests
attrib -R /S /D tests\*
```

Unlock before adding a brand-new test if the directory itself is locked.

### Agent hooks

`scripts/guard-test-edits.py` reads PreToolUse JSON from stdin and blocks
edits to existing test files (exit 2). Copy a template from
`templates/hooks/`:

| Agent | Template | Destination |
| --- | --- | --- |
| Claude Code | `templates/hooks/claude-settings-hooks.json` | merge into `.claude/settings.json` |
| Cursor | `templates/hooks/cursor-hooks.json` | `.cursor/hooks.json` |
| Google Antigravity | `templates/hooks/antigravity-hooks.json` | `.agents/hooks.json` |

Third-party agent apps without native hooks should rely on
`scripts/check-test-integrity.sh` plus `scripts/test-lock.sh` or
`attrib +R`.

### Worktree helper quickstart

```bash
scripts/swarm-worktree.sh create auth-split api ui --base main
scripts/swarm-worktree.sh status auth-split
# workers commit on swarm/auth-split/api and swarm/auth-split/ui
scripts/swarm-worktree.sh merge auth-split --into feature/auth-split
make verify
scripts/swarm-worktree.sh cleanup auth-split --delete-branches
```

Worktrees are created at `.worktrees/<task>/<worker>` on branches
`swarm/<task>/<worker>`. `.worktrees/` is gitignored. `merge` stops on
the first conflict and prints recovery steps. `cleanup --delete-branches`
refuses unmerged branches unless `--force` is passed.

**Automatic S vs M/L obligations:** size S stays fast and skips obligation
ceremony. For size M (existing modules) and size L, `/grill-to-doc` or
`/plan` lists adds/revises/retires in the spec, `/verify` re-runs active
checks and reports retained functionality and conformance, and `/compound`
updates `docs/obligations.md` in the final commit. You do not need to
invoke `/long-horizon-coding` by hand for that path.

For multi-session work, keep `docs/obligations.md` and `docs/checkpoint.md`
in the repo. Report **retained functionality** and **conformance** as
separate ratios with denominators.

## Plugin installation (auto-updating)

A plugin updates itself. The skills CLI and helper scripts copy editable
files into your project, and you update those by hand. Pick one route per
agent. Installing both a plugin and a manual copy gives you every skill
twice.

### Cursor

1. Open **Customize**.
2. Choose **From GitHub Repository**.
3. Enter `https://github.com/sonhain/ai-workflow`.
4. Install the `ai-workflow` plugin from the `sonhain` marketplace.

The repository ships `.cursor-plugin/marketplace.json` and
`.cursor-plugin/plugin.json`. Turn on marketplace auto refresh if Cursor
offers it, so later pushes update the installed plugin.

### Claude Code

```bash
claude plugin marketplace add sonhain/ai-workflow
claude plugin install ai-workflow@sonhain
```

Updates follow the plugin `version` in `.claude-plugin/plugin.json`.

### Codex

```bash
codex plugin marketplace add sonhain/ai-workflow
codex plugin add ai-workflow@sonhain
```

Codex reads `.claude-plugin/` when no `.codex-plugin/` manifest is present.
Updates itself at startup.

### GitHub Copilot

```bash
copilot plugin marketplace add sonhain/ai-workflow
copilot plugin install ai-workflow@sonhain
```

Then, once, add to `~/.copilot/settings.json` if you want automatic updates:

```json
{
  "extraKnownMarketplaces": {
    "sonhain": {
      "source": { "source": "github", "repo": "sonhain/ai-workflow" },
      "autoUpdate": true
    }
  }
}
```

In VS Code, run **Chat: Install Plugin From Source** and enter
`https://github.com/sonhain/ai-workflow`.

### Google Antigravity

```bash
agy plugin install https://github.com/sonhain/ai-workflow
```

Manual plugin folder:

- Workspace: `.agents/plugins/ai-workflow`
- Global: `~/.gemini/config/plugins/ai-workflow`

Direct skills install (no plugin):

```bash
make install-antigravity
make install-antigravity PROJECT=1 TARGET=/path/to/project
```

That copies skills to `~/.gemini/config/skills/` globally, or to
`<workspace>/.agents/skills/` for a project install. The repository ships
`.antigravity-plugin/plugin.json`, which points Antigravity at
`skills/engineering` and `skills/productivity`.

## Manual installation (editable files)

Use this route when you want to edit skill files in the project. Do not
combine it with the plugin install above in the same agent.

### skills CLI (Cursor, Claude Code, Codex, and others)

```bash
npx skills@latest add sonhain/ai-workflow -a cursor
npx skills@latest add sonhain/ai-workflow -a claude-code
npx skills@latest add sonhain/ai-workflow -a codex
```

Omit `-a` to choose the agent. When asked which skills to take, include
`setup-ai-workflow`. To update later: `npx skills@latest update`, then re-run
`add` to pick up new skills.

### Copy or sync with the helper scripts

From a clone of this repository:

```bash
# macOS / Linux / Git Bash
bash scripts/install.sh --target /path/to/project --dest all
bash scripts/install.sh --target /path/to/project --dest cursor --skills grill-with-docs,implement,tdd
bash scripts/install.sh --global --dest cursor
bash scripts/install.sh --dest antigravity
bash scripts/install.sh --dest antigravity --project --target /path/to/project
```

```powershell
# Windows PowerShell
.\scripts\install.ps1 -Target C:\src\project -Dest all
.\scripts\install.ps1 -Target C:\src\project -Dest cursor -Skills grill-with-docs,implement,tdd
.\scripts\install.ps1 -Global -Dest cursor
```

```bash
make install TARGET=/path/to/project DEST=cursor
```

Destinations:

| `--dest` | Project path | Global path |
| --- | --- | --- |
| `cursor` | `.cursor/skills/` | `~/.cursor/skills/` |
| `claude` | `.claude/skills/` | `~/.claude/skills/` |
| `agents` | `.agents/skills/` | `~/.agents/skills/` |
| `codex` / `copilot` | `.agents/skills/` | `~/.agents/skills/` |
| `antigravity` | `.agents/skills/` with `--project` | `~/.gemini/config/skills/` |
| `all` | cursor + claude + agents | cursor + claude + agents |

You can also copy `skills/engineering/<name>/` or
`skills/productivity/<name>/` into those folders by hand. Copy the whole
skill folder, not only `SKILL.md`. The `/harness` skill ships its runtime
in `skills/engineering/harness/scripts/`; after install, run
`bash <skill-dir>/scripts/harness.sh "$TASK"` or vendor the scripts with
`bash <skill-dir>/scripts/install-into-project.sh`. `/l-harness` installs
beside it; Antigravity project copies land in `.agents/skills/l-harness`.
On Windows, run `bash <l-harness-skill-dir>/scripts/run-l-harness.sh "$TASK"`
in Git Bash. Before the first loop, run
`bash <l-harness-skill-dir>/scripts/run-l-harness.sh --doctor "$TASK"`.
When the workflow runs from Antigravity, set `HARNESS_AGENT=agy` and use
`agy -p "$HARNESS_PROMPT"`. For an unattended loop between the two human gates, run exactly one
foreground command:
`bash <l-harness-skill-dir>/scripts/run-l-harness.sh "$TASK" --auto --agent agy`
and wait for it. Do not poll with `ps` / `Get-Process`. Check progress
with `--status "$TASK"`. `--auto` never skips contract approval or the
human merge.

Antigravity: Settings > Permissions > Permission Preset **Auto**
(recommended). **Turbo** is unrestricted and not recommended on a
personal machine. Older IDE builds can use Terminal command auto
execution with Request Review plus an Allow list.

### Using skills in Cursor

1. Type `/` in Agent chat and choose a skill for one message.
2. Press **Alt+Enter** (Windows) or **Option+Enter** (macOS) to keep a skill
   on as a Custom Mode for the whole session. Use this for `tdd`,
   `implement`, or `long-horizon-coding`.

### Using skills in Claude Code

Invoke with `/skill-name`. The legacy commands in `.claude/commands/`
(`/grill`, `/plan`, `/implement`, `/compound`) remain as thin wrappers.

### Using skills in Codex

Each skill ships `agents/openai.yaml` for Codex UI metadata. User-invoked
skills set `policy.allow_implicit_invocation: false`.

### After install

In the target project, run **`/setup-ai-workflow`** once. It configures the
issue tracker, triage labels, domain docs, `docs/obligations.md`, and
`docs/checkpoint.md`.

## Paste-into-agent install prompt

Paste this into Cursor, Claude Code, or Codex in any project:

```text
Install and configure the AI workflow from https://github.com/sonhain/ai-workflow in this project.

1. Install the skills for the agent I am using. Prefer the plugin route
   when I want auto-updates:
   - Cursor: Customize -> From GitHub Repository ->
     https://github.com/sonhain/ai-workflow
   - Claude Code: claude plugin marketplace add sonhain/ai-workflow
     then claude plugin install ai-workflow@sonhain
   - Codex: codex plugin marketplace add sonhain/ai-workflow
     then codex plugin add ai-workflow@sonhain
   If I want editable files instead, use:
   npx skills@latest add sonhain/ai-workflow -a cursor
   (use -a claude-code or -a codex when that is the current agent).
   Do not install both the plugin and a manual copy in the same agent.
   If the CLI is unavailable, copy skill folders into .cursor/skills/,
   .claude/skills/, or .agents/skills/. Include setup-ai-workflow,
   size-task, grill-to-doc, plan, implement, verify, independent-review,
   human-approval, compound, tdd, and long-horizon-coding.
2. If missing, add docs/obligations.md and docs/checkpoint.md from the
   workflow templates. Do not overwrite an existing obligation record.
3. Add a short Steps 0-7 pointer to CLAUDE.md or AGENTS.md if neither
   already describes the canonical workflow. Do not delete existing
   project rules.
4. Detect the project's verify command (make verify, pnpm verify, or the
   repo equivalent) and tell me what it is.
5. Run /setup-ai-workflow, or follow that skill, to configure the issue
   tracker, triage labels, and domain docs.
6. Summarize what was installed and the canonical Steps 0-7 flow:
   size-task -> grill-to-doc -> plan -> implement -> verify ->
   independent-review -> human-approval -> compound.
   Size S uses 3 -> 4 -> 7. Size L also writes docs/specs/<task>.state.md
   and uses long-horizon-coding.
```

## Skill index

Invocation: **user-invoked** skills run only when you type them
(`disable-model-invocation: true`). **Model-invoked** skills can also be
reached by the agent when the task fits.

### Size shortcuts

- **[s](skills/engineering/s/SKILL.md)**: Size S shortcut. Implement, verify, optional compound.
- **[m](skills/engineering/m/SKILL.md)**: Size M shortcut. Gated Steps 1-7, with resume.
- **[l](skills/engineering/l/SKILL.md)**: Size L shortcut. Gated Steps 1-7 plus phases and obligations.
- **[l-harness](skills/engineering/l-harness/SKILL.md)**: Size L plus the harness loop, with two mandatory human gates.

### Canonical Steps 0-7

- **[size-task](skills/engineering/size-task/SKILL.md)**: Step 0. Triage S / M / L and point at `/s`, `/m`, or `/l`.
- **[grill-to-doc](skills/engineering/grill-to-doc/SKILL.md)**: Step 1. Interview, then write `docs/specs/<task>.md`.
- **[plan](skills/engineering/plan/SKILL.md)**: Step 2. Write `docs/specs/<task>.plan.md`.
- **[implement](skills/engineering/implement/SKILL.md)**: Step 3. Test-first implementation.
- **[verify](skills/engineering/verify/SKILL.md)**: Step 4. Single verify command.
- **[independent-review](skills/engineering/independent-review/SKILL.md)**: Step 5. Fresh-session review.
- **[human-approval](skills/engineering/human-approval/SKILL.md)**: Step 6. Human diff and flow check.
- **[compound](skills/engineering/compound/SKILL.md)**: Step 7. At most 3 verifiable lessons.

### Engineering: user-invoked

- **[ask-workflow](skills/engineering/ask-workflow/SKILL.md)**: Router over the canonical 0-7 workflow.
- **[ask-matt](skills/engineering/ask-matt/SKILL.md)**: Original engineering router from `mattpocock/skills`.
- **[grill-with-docs](skills/engineering/grill-with-docs/SKILL.md)**: Grilling session that also updates `GLOSSARY.md` and ADRs.
- **[triage](skills/engineering/triage/SKILL.md)**: Move issues through triage roles.
- **[improve-codebase-architecture](skills/engineering/improve-codebase-architecture/SKILL.md)**: Survey deepening opportunities, then grill the chosen one.
- **[setup-ai-workflow](skills/engineering/setup-ai-workflow/SKILL.md)**: Configure tracker, labels, domain docs, obligations, and checkpoint.
- **[setup-matt-pocock-skills](skills/engineering/setup-matt-pocock-skills/SKILL.md)**: Original tracker and domain setup; kept so existing references work.
- **[to-spec](skills/engineering/to-spec/SKILL.md)**: Turn the current conversation into a spec.
- **[to-tickets](skills/engineering/to-tickets/SKILL.md)**: Break a plan or spec into tracer-bullet tickets.
- **[harness](skills/engineering/harness/SKILL.md)**: Autonomous long-horizon loop with an independent evaluator for size L multi-feature work.
- **[swarm](skills/engineering/swarm/SKILL.md)**: Fan out bounded multi-agent work with disjoint ownership and coordinator-only integration.
- **[implement-spec](skills/engineering/implement-spec/SKILL.md)**: Implement a whole spec on one integration branch.
- **[wayfinder](skills/engineering/wayfinder/SKILL.md)**: Chart a foggy multi-session effort as decision tickets.
- **[retro](skills/engineering/retro/SKILL.md)**: Suggest environment improvements after a session.

### Engineering: model-invoked

- **[prototype](skills/engineering/prototype/SKILL.md)**: Throwaway prototype for a design question.
- **[diagnosing-bugs](skills/engineering/diagnosing-bugs/SKILL.md)**: Disciplined diagnosis loop for hard bugs.
- **[research](skills/engineering/research/SKILL.md)**: Investigate a question against primary sources.
- **[tdd](skills/engineering/tdd/SKILL.md)**: Red-green-refactor, one vertical slice at a time.
- **[domain-modeling](skills/engineering/domain-modeling/SKILL.md)**: Sharpen glossary terms and record ADRs.
- **[codebase-design](skills/engineering/codebase-design/SKILL.md)**: Deep-module vocabulary and seams.
- **[code-review](skills/engineering/code-review/SKILL.md)**: Independent Standards + Spec review of a diff.
- **[pr](skills/engineering/pr/SKILL.md)**: Shape a pull request body.
- **[wizard](skills/engineering/wizard/SKILL.md)**: Generate a bash wizard for human-only steps.
- **[long-horizon-coding](skills/engineering/long-horizon-coding/SKILL.md)**: Obligation record, staged verification, and session checkpoints.

### Productivity: user-invoked

- **[grill-me](skills/productivity/grill-me/SKILL.md)**: Relentless interview with no repo docs.
- **[handoff](skills/productivity/handoff/SKILL.md)**: Compact the conversation for another agent.
- **[teach](skills/productivity/teach/SKILL.md)**: Teach a concept over multiple sessions.
- **[to-questionnaire](skills/productivity/to-questionnaire/SKILL.md)**: Turn a blocked decision into a questionnaire.
- **[wait-what](skills/productivity/wait-what/SKILL.md)**: Re-pitch a message that did not land.

### Productivity: model-invoked

- **[grilling](skills/productivity/grilling/SKILL.md)**: Interview primitive behind grill-me and grill-with-docs.
- **[writing-for-agents](skills/productivity/writing-for-agents/SKILL.md)**: Write skills, AGENTS.md, CLAUDE.md, and pointed-at docs.

## Repository layout

```text
.
├── .antigravity-plugin/      # Google Antigravity plugin manifest
├── .claude-plugin/           # Claude Code / Codex / Copilot plugin + marketplace
├── .cursor-plugin/           # Cursor plugin + marketplace
├── skills/
│   ├── engineering/          # daily code work + workflow additions
│   └── productivity/         # grilling, handoff, writing for agents
├── templates/                # spec, plan, state, obligations, CLAUDE.md, AGENTS.md, hooks
├── scripts/
│   ├── install.sh            # Bash installer
│   ├── install.ps1           # PowerShell installer
│   ├── check-skills.py       # frontmatter, body, relative links
│   ├── test-install.sh       # installer smoke test
│   ├── swarm-worktree.sh     # git worktree helper for /swarm
│   ├── test-swarm-worktree.sh
│   ├── check-test-integrity.sh
│   ├── test-check-test-integrity.sh
│   ├── test-install-harness.sh
│   ├── harness/harness.sh    # thin wrapper around the skill copy
│   ├── guard-test-edits.py
│   ├── test-lock.sh
│   └── test-lock.ps1
├── docs/
│   ├── obligations.md        # starter obligation table for this repo
│   ├── checkpoint.md
│   └── specs/
├── .claude/commands/         # legacy Claude Code wrappers
├── .ai/                      # optional lightweight plan template
├── Makefile                  # make verify
└── LICENSE / NOTICE.md
```

## Verify

```bash
make verify
```

This checks every `SKILL.md` for valid YAML frontmatter (`name`,
`description`), a non-empty body, and valid relative links, validates the
plugin and marketplace manifests, smoke-tests the Bash installer, runs
the swarm worktree helper tests, runs the test-integrity checker
plus `scripts/test-check-test-integrity.sh`, runs the harness tests,
and checks that `/harness` still works after a project skill install,
and runs the `/l-harness` helper tests.

Adopting projects should keep a single verify command of their own
(`pnpm lint && pnpm typecheck && pnpm test && pnpm build`, or the Go
equivalent) and run it before claiming done.

## Attribution

Skills originating in [mattpocock/skills](https://github.com/mattpocock/skills)
are Copyright (c) 2026 Matt Pocock, MIT License. See [LICENSE](LICENSE) and
[NOTICE.md](NOTICE.md).

`long-horizon-coding` is derived from *From Tasks to Projects*,
arXiv:2612.21569.
