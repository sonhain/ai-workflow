# Agent notes

Follow `CLAUDE.md` when it exists. Otherwise use this file as the always-on
pointer set.

## Canonical workflow

`/size-task` -> `/grill-to-doc` -> `/plan` -> `/implement` -> `/verify` ->
`/independent-review` -> `/human-approval` -> `/compound`.

Size S skips to `/implement` -> `/verify` -> `/compound`.
Size L also writes `docs/specs/<task>.state.md` and uses
`/long-horizon-coding`.

Specs: `docs/specs/<task>.md`, `.plan.md`, `.state.md`.
