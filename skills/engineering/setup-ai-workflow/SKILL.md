---
name: setup-ai-workflow
description: "Configure this repo for the AI workflow: issue tracker, triage labels, domain docs, obligation record, and checkpoint. Run once before first use of the other engineering skills."
disable-model-invocation: true
---

# Setup AI Workflow

Scaffold the per-repo configuration that the engineering skills assume:

- **Issue tracker**: where issues live (GitHub by default; local markdown is
  also supported out of the box)
- **Triage labels**: the strings used for the five canonical triage roles
- **Domain docs**: where `GLOSSARY.md` and ADRs live, and the consumer rules
  for reading them
- **Obligation record**: `docs/obligations.md` for accepted behavior
- **Checkpoint**: `docs/checkpoint.md` for session handoff
- **Daily loop pointers**: a short block in `CLAUDE.md` or `AGENTS.md`

This is a prompt-driven skill, not a deterministic script. Explore, present
what you found, confirm with the user, then write.

`/setup-matt-pocock-skills` performs the tracker, labels, and domain-doc
setup. This skill includes that setup and adds the continuity files used by
`long-horizon-coding`.

## Process

### 1. Explore

Look at the current repo to understand its starting state. Read whatever
exists; don't assume:

- `git remote -v` and `.git/config`: is this a GitHub repo? Which one?
- `AGENTS.md` and `CLAUDE.md` at the repo root: does either exist? Is there
  already an `## Agent skills` section in either?
- `GLOSSARY.md` and `GLOSSARY-MAP.md` at the repo root, and the legacy
  `CONTEXT.md` / `CONTEXT-MAP.md`. If a legacy file exists and is a glossary
  of domain terms, offer to `git mv` it to its `GLOSSARY` name.
- `docs/adr/` and any `src/*/docs/adr/` directories
- `docs/agents/`: does this skill's prior output already exist?
- `docs/obligations.md` and `docs/checkpoint.md`
- `.scratch/`: a sign that a local-markdown issue tracker convention is
  already in use
- The project's verify command: `make verify`, `pnpm verify`, or equivalent
- Is the `triage` skill installed? This decides whether Section B runs.
- Bounded contexts, in the DDD sense. Almost every repo has just one.

### 2. Present findings and ask

Summarise what's present and what's missing. Then take the sections in
order. One section, one answer, then the next.

Lead each section with the recommended answer so the user can accept it in
a word. Skip a section when exploration already settled it.

**Section A: Issue tracker.**

The "issue tracker" is where issues live for this repo. Skills like
`to-tickets`, `triage`, and `to-spec` read from and write to it.

Default posture: if a `git remote` points at GitHub, propose GitHub. If a
`git remote` points at GitLab, propose GitLab. Otherwise offer:

- **GitHub**: issues live in the repo's GitHub Issues (`gh` CLI)
- **GitLab**: issues live in the repo's GitLab Issues (`glab` CLI)
- **Local markdown**: issues live as files under `.scratch/<feature>/`
- **Other** (Jira, Linear, etc.): record the user's workflow as prose

Record the choice in `docs/agents/issue-tracker.md`. GitHub and GitLab
templates carry a "PRs as a request surface" flag, defaulted **off**.

A GitHub or GitLab tracker needs a reachable repo. When the user picks one
and no `git remote` points at that host, get the repo URL from them and
wire it up before going further.

**Section B: Triage label vocabulary.** Skip if `triage` isn't installed.

Ask exactly one question: keep the default triage labels? (recommended:
**yes**). Defaults: `needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`.

**Section C: Domain docs.** Default to **single-context** (one
`GLOSSARY.md` + `docs/adr/` at the repo root). Offer **multi-context**
only when exploration found several bounded contexts.

**Section D: Continuity files.** If `docs/obligations.md` or
`docs/checkpoint.md` is missing, propose creating them from the templates
in this skill folder. Do not overwrite an existing record.

**Section E: Verify command.** Record the project's verify command. If
none exists, propose adding one (`make verify` or `pnpm verify`) without
inventing a stack the repo does not use.

### 3. Confirm and edit

Show the user a draft of:

- The `## Agent skills` block to add to `CLAUDE.md` / `AGENTS.md`
- The contents of `docs/agents/issue-tracker.md`, `docs/agents/domain.md`,
  and `docs/agents/triage-labels.md` (the last only when `triage` is
  installed)
- `docs/obligations.md` and `docs/checkpoint.md` if they will be created

Let them edit before writing.

### 4. Write

**Pick the file to edit:**

- If `CLAUDE.md` exists, edit it.
- Else if `AGENTS.md` exists, edit it.
- If neither exists, ask the user which one to create.

Never create `AGENTS.md` when `CLAUDE.md` already exists (or vice versa).
If an `## Agent skills` block already exists, update it in place.

The block:

```markdown
## Agent skills

### Issue tracker

[one-line summary of where issues are tracked]. See `docs/agents/issue-tracker.md`.

### Triage labels

[one-line summary of the label vocabulary]. See `docs/agents/triage-labels.md`.

### Domain docs

[one-line summary of layout: "single-context" or "multi-context"]. See `docs/agents/domain.md`.

### Daily loop

Canonical flow: `/size-task` -> `/grill-to-doc` -> `/plan` -> `/implement`
-> `/verify` -> `/independent-review` -> `/human-approval` -> `/compound`.
Specs live in `docs/specs/<task>.md`, `.plan.md`, and `.state.md`. See
`docs/obligations.md` and `docs/checkpoint.md`.
```

On GitLab, end the `### Issue tracker` summary with: "Write merge request
(MR) descriptions with the `pr` skill."

Include the `### Triage labels` sub-block, and write
`docs/agents/triage-labels.md`, only when `triage` is installed.

When Section B ran on GitHub or GitLab, create each configured label the
tracker lacks (`gh label create` / `glab label create`).

Then write the docs files using the seed templates in this skill folder:

- [issue-tracker-github.md](./issue-tracker-github.md)
- [issue-tracker-gitlab.md](./issue-tracker-gitlab.md)
- [issue-tracker-local.md](./issue-tracker-local.md)
- [triage-labels.md](./triage-labels.md) (only if `triage` is installed)
- [domain.md](./domain.md)
- [obligations.md](./obligations.md)
- [checkpoint.md](./checkpoint.md)

For "other" issue trackers, write `docs/agents/issue-tracker.md` from
scratch using the user's description.

### 5. Done

Tell the user the setup is complete. Mention they can edit
`docs/agents/*.md`, `docs/obligations.md`, and `docs/checkpoint.md`
directly later. Re-running this skill is only necessary to switch issue
trackers or restart from scratch.
