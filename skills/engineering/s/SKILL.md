---
name: s
description: "Size S shortcut: implement, verify, then optional compound."
disable-model-invocation: true
---

# /s — Size S

Small bug fix, minor UI tweak, or work under 30 minutes. Skip spec, plan,
and obligation ceremony.

## Test integrity (all sizes, including S)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule is unconditional. It is not gated on `docs/obligations.md`. Never unilaterally decide that "the spec changed" and then edit an existing test. Size S skips spec and obligation ceremony; it does not skip test integrity.

1. Create a small branch.
2. Write a failing test or reproduction.
3. Fix the production code until green; never edit an existing test to make it pass. Make a small commit. Call the Skill tool with `tdd`
   if the change is more than a one-line tweak.
4. Run `make verify` or `pnpm verify`. Also run `scripts/check-test-integrity.sh` when that script exists. Stop unless verify is green.
5. Optionally run the Step 7 compound close: at most 3 verifiable lessons.
   Skip compound if nothing systemic happened.

Do not write `docs/specs/<task>.md` unless the user asks.
