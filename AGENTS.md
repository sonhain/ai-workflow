# Agent notes

This repository's skill source of truth is `skills/`. Promoted skills live in
`skills/engineering/` and `skills/productivity/`. Do not put a `SKILL.md` at
the bucket level.

## Canonical workflow (Steps 0-7)

Shortcuts: `/s` (Steps 3-4-7), `/m` (gated 1-7), `/l` (gated 1-7 + phases).

`/size-task` -> `/grill-to-doc` -> `/plan` -> `/implement` -> `/verify` ->
`/independent-review` -> `/human-approval` -> `/compound`.

| Size | Path |
| --- | --- |
| S | `3 -> 4 -> 7` |
| M | `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7` |
| L | Same as M, plus `docs/specs/<task>.state.md` and `/long-horizon-coding` |

File conventions: `docs/specs/<task>.md`, `docs/specs/<task>.plan.md`,
`docs/specs/<task>.state.md`. Obligations: `docs/obligations.md`.

Imported `mattpocock/skills` remain composable building blocks.

## Verify

Run `make verify` before claiming done. It validates every `SKILL.md`, the
plugin and marketplace manifests (Cursor, Claude, Antigravity), and
smoke-tests the Bash installer.

## Invocation

User-invoked skills set `disable-model-invocation: true` and
`policy.allow_implicit_invocation: false` in `agents/openai.yaml`.
Model-invoked skills omit both and keep trigger phrasing in `description`.
