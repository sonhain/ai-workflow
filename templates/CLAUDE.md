# Project Rules & Context

> Keep this file concise (under 150 lines). Prune monthly.

## Canonical workflow (Steps 0-7)

0. `/size-task` — S: `3 -> 4 -> 7`. M: `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7`. L: same as M, plus `docs/specs/<task>.state.md` and `/long-horizon-coding`.
1. `/grill-to-doc` — one question at a time; write `docs/specs/<task>.md`. Gate: every acceptance criterion maps to a test.
2. `/plan` — save `docs/specs/<task>.plan.md`. Gate: human approves the plan.
3. `/implement` — failing test first, small commits. If it is not in the spec, stop and ask.
4. `/verify` — `make verify` or `pnpm verify`. Gate: must be green.
5. `/independent-review` — fresh session, spec + `git diff main...HEAD`, five criteria, no code edits, max 2 rounds.
6. `/human-approval` — human reads the diff and runs the main flow. Mandatory for money, auth, or real data.
7. `/compound` — at most 3 verifiable lessons; update or delete the spec.

## Project rules

- Stay inside the spec. If something is unclear, stop and ask.
- One task, one branch (or worktree), small commits, tests first.
- Obligation record: `docs/obligations.md`. Re-run every `active` obligation before claiming done.
- Before a mid-work stop or handoff, update `docs/checkpoint.md`.

## Verify

- **Verify**: `make verify` (or `pnpm verify`)

## Lessons Learned (Compound)

<!-- Add at most 3 specific, checkable lines per session. Prune monthly. -->
