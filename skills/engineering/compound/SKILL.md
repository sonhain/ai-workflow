---
name: compound
description: "Capture recurring mistakes from this session into steering files, rules, or skills."
disable-model-invocation: true
---

# Step 7: Compound

Close the loop by turning this session's repeated mistakes into a durable
improvement.

Call the Skill tool with `writing-for-agents` before editing any steering
file or skill.

## Process

1. Review the session: what mistakes the agent made, what the human had to
   fix manually, and what review caught.
2. Keep only systemic mistakes. One-off typos do not earn a rule.
3. Propose **at most 3** concrete, verifiable rules or learnings to add to
   `CLAUDE.md` (or rules/skills).
4. Ask the user which lessons to keep. Do not write until they confirm.
5. Place each accepted lesson in the cheapest durable home:
   - Automated check if a linter, test, or CI job can catch it
   - `.cursor/rules/` (or the harness equivalent) for a scoped coding rule
   - `CLAUDE.md` / `AGENTS.md` only for a short always-on pointer
   - A skill when the lesson is a reusable procedure
6. Update `docs/specs/<task>.md` to match the actual code, or delete it if
   it no longer has value. Also clean up `.plan.md` and `.state.md` when
   they are no longer needed.
7. Size **S** skips obligation updates. For size **M/L**, update
   `docs/obligations.md` in the same final commit: add newly accepted
   obligations, each with a concrete check command, and apply any
   `revised by` / `retired by` status updates from the spec.

## Hygiene

- Add at most 3 lines per session.
- Review `CLAUDE.md` monthly to prune stale or duplicate rules so the rule
  file never bloats.

## Output

- Lessons proposed, and which ones were written
- Files changed
- Spec updated or removed
- Obligation rows added, revised, or retired, if any
