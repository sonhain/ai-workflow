---
name: independent-review
description: "Review spec plus git diff in a fresh session. Do not edit code."
disable-model-invocation: true
---

# Step 5: Independent Review

Run this in a fresh session or subagent with **no prior coding chat
history**. Start every subagent with a fresh context window.

Inputs only:

- the spec: `docs/specs/<task>.md`
- the diff: `git diff main...HEAD`

If `main` is not the base branch, use the repository's default base.

## Check these 5 criteria

1. Every acceptance criterion has a test
2. No out-of-scope changes
3. Logic bugs, edge cases, error handling
4. Security (auth/permissions, input validation, data exposure)
5. Regressions in related modules

List issues by severity with file and line numbers. **Do not edit code**
in this pass.

Hand findings back to the coding session to fix, then re-run `/verify`.
Maximum **2** review rounds. If issues remain, the human handles them.

The imported `code-review` skill remains available as a Standards + Spec
building block. This skill is the canonical Step 5 gate.
