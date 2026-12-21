# Agent notes

This repository's skill source of truth is `skills/`. Promoted skills live in
`skills/engineering/` and `skills/productivity/`. Do not put a `SKILL.md` at
the bucket level.

## Verify

Run `make verify` before claiming done. It validates every `SKILL.md`, the
plugin and marketplace manifests, and smoke-tests the Bash installer.

## Daily loop

`/grill-with-docs` -> `/implement` -> `/code-review` -> `/retro` / `/compound`.
Use `/long-horizon-coding` for multi-session work. Obligation record:
`docs/obligations.md`. Checkpoint: `docs/checkpoint.md`.

## Invocation

User-invoked skills set `disable-model-invocation: true` and
`policy.allow_implicit_invocation: false` in `agents/openai.yaml`.
Model-invoked skills omit both and keep trigger phrasing in `description`.
