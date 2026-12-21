---
name: verify
description: "Run the project's single verify command and stop unless it is green."
disable-model-invocation: true
---

# Step 4: Automated Verify

Run lint, typecheck, full tests, and build behind one command that both
human and agent call:

- `make verify`, or
- `pnpm verify`, or
- the repository's documented equivalent

Report static/lint, build, tests, and runtime as separate stages.

If `docs/obligations.md` exists, also re-run every `active` obligation
check. Call the Skill tool with `long-horizon-coding` when that record is
in play.

## Gate

Verify must be green before Step 5. If it is red, fix the failure and run
this step again. Do not start `/independent-review` on a red verify.
