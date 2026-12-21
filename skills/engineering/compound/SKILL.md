---
name: compound
description: "Capture recurring mistakes from this session into steering files, rules, or skills."
disable-model-invocation: true
---

# Compound

Close the daily loop by turning this session's repeated mistakes into a
durable improvement. Retro looks at the agent's **environment**. Compound
writes the smallest checkable lesson that would have prevented the same
mistake next time.

Call the Skill tool with `writing-for-agents` before editing any steering
file or skill.

## Process

1. Review this session: what the agent got wrong, what the user had to fix
   by hand, and what independent review caught.
2. Keep only **systemic** mistakes: the same class of error would happen
   again on a later task. One-off typos do not earn a rule.
3. Propose at most **three** lessons. Each lesson must be specific and
   checkable (a command, a file, a forbidden pattern, or a required step).
4. Ask the user which lessons to keep. Do not write until they confirm.
5. Place each accepted lesson in the cheapest durable home:
   - **Automated check** if a linter, test, or CI job can catch it.
   - **`.cursor/rules/`** (or the harness equivalent) for a scoped coding
     rule.
   - **`CLAUDE.md` / `AGENTS.md`** only for a short always-on pointer.
     Keep those files concise; prune outdated lessons every few weeks.
   - **A skill** when the lesson is a reusable procedure.
6. Update `docs/specs/` so the spec matches the code that landed, or delete
   the spec if it no longer has value.
7. If `docs/obligations.md` exists, add or revise obligations for any newly
   accepted behavior, in the same commit as the lesson when the lesson
   changes required behavior.

## Output

- Lessons proposed, and which ones were written.
- Files changed.
- Spec updated or removed.
- Obligation rows added, revised, or retired, if any.
