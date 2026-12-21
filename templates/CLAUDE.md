# Project Rules & Context

> Keep this file concise (under 150 lines). Prune outdated or duplicate rules every 2–4 weeks.

## Project rules

- Run the project's verify command (`make verify` or `pnpm verify`) before claiming done.
- Stay inside the spec. If something is unclear, stop and ask.
- One task, one branch, small commits, tests first.
- Specs live in `docs/specs/<task>.md`.
- Obligation record: `docs/obligations.md`. Re-run every `active` obligation before claiming done. Update the record in the same commit when behavior is added, revised, or retired. Do not edit a red test expectation unless the requirement itself changed.
- Before a mid-work stop or handoff, update `docs/checkpoint.md`.

## Daily loop

1. `/grill-with-docs` (or `/grill-me` with no repo)
2. `/to-spec` and `/to-tickets` when the work is larger than one slice
3. `/implement` with `/tdd` and `/long-horizon-coding`
4. `/code-review` (independent diff review)
5. `/retro` and `/compound`

## Verify

- **Verify**: `make verify` (or `pnpm verify`: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`)

## Lessons Learned (Compound)

<!-- Add at most 1–3 specific, checkable lines for systemic mistakes. Prune every 2–4 weeks. -->
