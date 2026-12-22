# Agent notes

Follow `CLAUDE.md` when it exists. Otherwise use this file as the always-on
pointer set.

## Test integrity (all sizes, including S)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule is unconditional. It is not gated on `docs/obligations.md`. The agent must never unilaterally decide that "the spec changed" and then edit an existing test.

## Canonical workflow

`/size-task` -> `/grill-to-doc` -> `/plan` -> `/implement` -> `/verify` ->
`/independent-review` -> `/human-approval` -> `/compound`.

Size S skips to `/implement` -> `/verify` -> `/compound`.
Size L also writes `docs/specs/<task>.state.md` and uses
`/long-horizon-coding`.

Specs: `docs/specs/<task>.md`, `.plan.md`, `.state.md`.
