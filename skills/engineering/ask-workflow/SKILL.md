---
name: ask-workflow
description: Ask which skill or flow fits your situation. A router over the daily engineering loop in this repo.
disable-model-invocation: true
---

# Ask Workflow

You do not remember every skill, so ask.

Before stating what a skill does or recommending a step be skipped, read that
skill's `SKILL.md`. The summaries here are for orientation only.

A **flow** is a path through the skills. Most work travels the daily loop.
Everything else is an on-ramp, a continuity habit, or a standalone tool.

## Daily loop

1. **`/grill-with-docs`** (or **`/grill-me`** when there is no repo) sharpens
   the idea by interview. In a working directory, prefer `grill-with-docs`:
   it leaves `GLOSSARY.md` and ADRs behind.
2. **`/to-spec`** turns the conversation into a spec. **`/to-tickets`**
   splits a larger spec into tracer-bullet tickets with blocking edges.
   Small work can skip tickets and go straight to implement.
3. **`/implement`** builds the work, driving **`/tdd`** at pre-agreed seams.
   Call **`/long-horizon-coding`** when `docs/obligations.md` exists or the
   work continues earlier accepted behavior: re-run every active obligation
   before claiming done, and update the record in the same commit.
4. **`/code-review`** is the independent diff review (Standards + Spec).
   `/implement` already closes with it. Run it again after review fixes.
5. **`/retro`** then **`/compound`** close the loop. Retro suggests
   environment improvements. Compound writes at most three checkable
   lessons into rules, `CLAUDE.md`, `AGENTS.md`, or skills.

Keep grilling, spec, and tickets in one unbroken context window when you
can. Start each `/implement` from the ticket and spec. Run `/retro` and
`/compound` in the session they look back on.

## Continuity across sessions

**`/long-horizon-coding`** is the multi-session habit: read
`docs/obligations.md` and `docs/checkpoint.md` on resume, report **retained
functionality** and **conformance** as separate ratios, and checkpoint
before a handoff. **`/handoff`** writes a portable note for another agent
or harness.

## On-ramps

- Incoming bugs and requests: **`/triage`**, then `/implement`.
- A hard bug: **`/diagnosing-bugs`**, then `/retro`.
- A foggy multi-session effort: **`/wayfinder`**, then `/to-spec`.
- A whole spec in one run: **`/implement-spec`**.

## Precondition

**`/setup-ai-workflow`**: run once per repo before the first engineering
flow. It configures the issue tracker, triage labels, domain docs,
`docs/obligations.md`, and `docs/checkpoint.md`.
**`/setup-matt-pocock-skills`** remains available as the original tracker
and domain setup if that name is what you remember.

## Other routers

**`/ask-matt`** is the original engineering router from `mattpocock/skills`.
Use `/ask-workflow` when you want this repo's daily loop, including
long-horizon continuity and compound.
