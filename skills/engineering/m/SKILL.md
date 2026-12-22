---
name: m
description: "Size M shortcut: gated Steps 1-7 for a normal feature."
disable-model-invocation: true
---

# /m — Size M

Normal feature, 1 to 3 hours. Run Steps 1-7 and pause at every human gate.
If the user passed a task slug, use it. Resume from the latest artifact
that already exists.

## Resume

- No `docs/specs/<task>.md` → start at Step 1.
- Spec exists, no approved `docs/specs/<task>.plan.md` → start at Step 2.
- Plan approved, work unfinished → start at Step 3.
- Implementation done, verify not green → start at Step 4.
- Verify green, review not done → start at Step 5.
- Review clean → Step 6, then Step 7.

## Flow

1. **Step 1.** Call the Skill tool twice, for `grilling` and
   `domain-modeling`. If the task touches existing modules and
   `docs/obligations.md` exists, list adds / `revised by` / `retired by`
   in `docs/specs/<task>.md`. **Stop.** Gate: every acceptance criterion
   is testable.
2. **Step 2.** Write `docs/specs/<task>.plan.md` with 5-30 minute tasks,
   files, and proving tests. **Stop for human approval.**
3. **Step 3.** Branch, failing test first, small commits. If it is not in
   the spec, stop and ask. After a test fails, fix production code only.
   Never edit, delete, skip, or weaken an existing test to make it pass.
   Changing an existing test expectation requires **explicit human
   approval**, not an agent-inferred spec change.
4. **Step 4.** Run `make verify` or `pnpm verify`. If `docs/obligations.md`
   exists, re-run active checks and report Retained functionality and
   Conformance with denominators. Gate: must be green.
5. **Step 5.** Independent review in a fresh subagent, or ask the user to
   open a fresh chat with the spec, `git diff main...HEAD`, and uncommitted
   or untracked changes. Do not edit code in the review pass. Max 2 fix
   rounds, re-running Step 4 after fixes.
6. **Step 6.** Stop for human approval: read the diff and run the main
   flow in dev.
7. **Step 7.** At most 3 verifiable lessons. Update `docs/obligations.md`
   in the final commit. Update or delete the spec.
