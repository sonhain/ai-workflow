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

## Size S

Run the verify command only. Skip obligation ceremony.

## Size M/L

If `docs/obligations.md` exists:

1. Call the Skill tool with `long-horizon-coding`.
2. Re-run every `active` obligation check.
3. Do **not** "fix" a red obligation by editing test expectations unless
   the spec explicitly revised or retired that requirement.
4. Report **Retained functionality** and **Conformance** separately, each
   with a denominator.

## Gate

Verify must be green before Step 5. If it is red, fix the failure and run
this step again. Do not start `/independent-review` on a red verify.
