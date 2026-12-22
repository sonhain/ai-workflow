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
- committed changes: `git diff main...HEAD` and `git log main..HEAD`
- uncommitted and untracked changes: `git diff main`, `git diff`,
  `git status --porcelain`, and `git ls-files --others --exclude-standard`

If `main` is not the base branch, use the repository's default base.

Inspect both committed **and** uncommitted work. Pending edits to test
files must not slip past review.

## Check these 6 criteria

1. Every acceptance criterion has a test
2. No out-of-scope changes
3. Logic bugs, edge cases, error handling
4. Security (auth/permissions, input validation, data exposure)
5. Regressions in related modules
6. **Test integrity:** no existing test files were modified, deleted,
   renamed, skipped with `.skip`/`.only`/`xit`/`xdescribe`, or weakened in
   assertions/snapshots without explicit human approval. New test files
   are allowed. Agent-inferred spec changes do not count as approval.

List issues by severity with file and line numbers. **Do not edit code**
in this pass.

Hand findings back to the coding session to fix, then re-run `/verify`.
Maximum **2** review rounds. If issues remain, the human handles them.

The imported `code-review` skill remains available as a Standards + Spec
building block. This skill is the canonical Step 5 gate.
