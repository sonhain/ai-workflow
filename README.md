# AI Workflow Skills

A portable, reusable Agent Skills repository for daily engineering work.
Install it as a plugin (auto-updating) or copy the skill files into any
project and use it with Cursor, Claude Code, Codex, GitHub Copilot, and
other Agent Skills-compatible tools.

This repo unifies:

- The original `ai-workflow` loop (grill, plan, implement, independent review,
  compound, `make verify`, obligation record)
- The full promoted skill set from
  [mattpocock/skills](https://github.com/mattpocock/skills) (MIT)
- Long-horizon continuity so later sessions inherit accepted behavior

## Daily loop

```text
grill-with-docs  ->  to-spec / to-tickets  ->  implement
        ->  code-review  ->  retro / compound
```

1. **`/grill-with-docs`** (or **`/grill-me`** with no repo) until the idea is
   no longer ambiguous.
2. **`/to-spec`** and, when the work is larger than one slice, **`/to-tickets`**.
3. **`/implement`** drives **`/tdd`**. If `docs/obligations.md` exists, it also
   uses **`/long-horizon-coding`**: re-run every active obligation, update the
   record in the same commit, and keep going only when verify is green.
4. **`/code-review`** is the independent diff review (Standards + Spec).
5. **`/retro`** then **`/compound`** capture environment fixes and at most
   three checkable lessons.

For multi-session work, keep `docs/obligations.md` and `docs/checkpoint.md`
in the repo. Do not treat chat history as project state.

Report two numbers with denominators:

- **Retained functionality** = active obligations still passing / active
  obligations with a check
- **Conformance** = currently required behaviors satisfied / all currently
  required behaviors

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
| `all` | all three | all three |

You can also copy `skills/engineering/<name>/` or
`skills/productivity/<name>/` into those folders by hand. Copy the whole
skill folder, not only `SKILL.md`.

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
   grill-with-docs, implement, tdd, code-review, retro, compound, and
   long-horizon-coding.
2. If missing, add docs/obligations.md and docs/checkpoint.md from the
   workflow templates. Do not overwrite an existing obligation record.
3. Add a short daily-loop pointer to CLAUDE.md or AGENTS.md if neither
   already describes the loop. Do not delete existing project rules.
4. Detect the project's verify command (make verify, pnpm verify, or the
   repo equivalent) and tell me what it is.
5. Run /setup-ai-workflow, or follow that skill, to configure the issue
   tracker, triage labels, and domain docs.
6. Summarize what was installed and the daily loop:
   grill-with-docs -> implement -> code-review -> retro/compound,
   with long-horizon-coding for multi-session continuity.
```

## Skill index

Invocation: **user-invoked** skills run only when you type them
(`disable-model-invocation: true`). **Model-invoked** skills can also be
reached by the agent when the task fits.

### Engineering: user-invoked

- **[ask-workflow](skills/engineering/ask-workflow/SKILL.md)**: Router over this repo's daily loop.
- **[ask-matt](skills/engineering/ask-matt/SKILL.md)**: Original engineering router from `mattpocock/skills`.
- **[grill-with-docs](skills/engineering/grill-with-docs/SKILL.md)**: Grilling session that also updates `GLOSSARY.md` and ADRs.
- **[triage](skills/engineering/triage/SKILL.md)**: Move issues through triage roles.
- **[improve-codebase-architecture](skills/engineering/improve-codebase-architecture/SKILL.md)**: Survey deepening opportunities, then grill the chosen one.
- **[setup-ai-workflow](skills/engineering/setup-ai-workflow/SKILL.md)**: Configure tracker, labels, domain docs, obligations, and checkpoint.
- **[setup-matt-pocock-skills](skills/engineering/setup-matt-pocock-skills/SKILL.md)**: Original tracker and domain setup; kept so existing references work.
- **[to-spec](skills/engineering/to-spec/SKILL.md)**: Turn the current conversation into a spec.
- **[to-tickets](skills/engineering/to-tickets/SKILL.md)**: Break a plan or spec into tracer-bullet tickets.
- **[implement](skills/engineering/implement/SKILL.md)**: Build from a spec or tickets with TDD, obligations, and code review.
- **[implement-spec](skills/engineering/implement-spec/SKILL.md)**: Implement a whole spec on one integration branch.
- **[wayfinder](skills/engineering/wayfinder/SKILL.md)**: Chart a foggy multi-session effort as decision tickets.
- **[retro](skills/engineering/retro/SKILL.md)**: Suggest environment improvements after a session.
- **[compound](skills/engineering/compound/SKILL.md)**: Capture recurring mistakes into rules, steering files, or skills.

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
├── .claude-plugin/           # Claude Code / Codex / Copilot plugin + marketplace
├── .cursor-plugin/           # Cursor plugin + marketplace
├── skills/
│   ├── engineering/          # daily code work + workflow additions
│   └── productivity/         # grilling, handoff, writing for agents
├── templates/                # obligations, checkpoint, CLAUDE.md, AGENTS.md
├── scripts/
│   ├── install.sh            # Bash installer
│   ├── install.ps1           # PowerShell installer
│   ├── check-skills.py       # frontmatter, body, relative links
│   └── test-install.sh       # installer smoke test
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
plugin and marketplace manifests, then smoke-tests the Bash installer.

Adopting projects should keep a single verify command of their own
(`pnpm lint && pnpm typecheck && pnpm test && pnpm build`, or the Go
equivalent) and run it before claiming done.

## Attribution

Skills originating in [mattpocock/skills](https://github.com/mattpocock/skills)
are Copyright (c) 2026 Matt Pocock, MIT License. See [LICENSE](LICENSE) and
[NOTICE.md](NOTICE.md).

`long-horizon-coding` is derived from *From Tasks to Projects*,
arXiv:2612.21569.
