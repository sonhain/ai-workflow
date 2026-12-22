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

When `scripts/check-test-integrity.sh` exists, run it as part of verify
(or immediately after the verify command). It must pass.

## Test integrity (all sizes: S, M, and L)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule applies to every size, including S. It is not gated on
`docs/obligations.md`. Never unilaterally decide that "the spec changed"
and then edit an existing test.

## Size S

Run the verify command only. Skip obligation ceremony. Still apply the
Test integrity rule above.

## Size M/L

If `docs/obligations.md` exists:

1. Call the Skill tool with `long-horizon-coding`.
2. Re-run every `active` obligation check.
3. Do **not** "fix" a red obligation by editing test expectations unless
   a human has given **explicit approval** to change that existing test.
   An agent-inferred spec change is not enough.
4. Report **Retained functionality** and **Conformance** separately, each
   with a denominator.

## Gate

Verify must be green before Step 5. If it is red, fix the production code;
never edit existing tests without explicit human approval. Then run this
step again. Do not start `/independent-review` on a red verify.
