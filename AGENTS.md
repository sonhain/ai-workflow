# Agent notes

This repository's skill source of truth is `skills/`. Promoted skills live in
`skills/engineering/` and `skills/productivity/`. Do not put a `SKILL.md` at
the bucket level.

## Test integrity (all sizes, including S)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule is unconditional. It is not gated on `docs/obligations.md`. The agent must never unilaterally decide that "the spec changed" and then edit an existing test.

## Canonical workflow (Steps 0-7)

Shortcuts: `/s` (Steps 3-4-7), `/m` (gated 1-7), `/l` (gated 1-7 + phases),
`/l-harness` (size L plus the harness loop, two human gates).

`/size-task` -> `/grill-to-doc` -> `/plan` -> `/implement` -> `/verify` ->
`/independent-review` -> `/human-approval` -> `/compound`.

| Size | Path |
| --- | --- |
| S | `3 -> 4 -> 7` |
| M | `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7` |
| L | Same as M, plus `docs/specs/<task>.state.md` and `/long-horizon-coding`. Multi-feature autonomous loop: `/harness`. Combined size L + harness: `/l-harness`. |

File conventions: `docs/specs/<task>.md`, `docs/specs/<task>.plan.md`,
`docs/specs/<task>.state.md`, and for `/harness`
`docs/specs/<task>.features.json`. Obligations: `docs/obligations.md`.

Imported `mattpocock/skills` remain composable building blocks.

## Swarm

`/swarm` fans out bounded multi-agent work: Parallel Build, Parallel
Research, Parallel Review, or Competing Approaches. Declare disjoint file
ownership before a build fan-out. Default to 2-4 workers. Workers never
merge to `main` or push. The coordinator integrates with
`scripts/swarm-worktree.sh` and runs `make verify`.

```bash
scripts/swarm-worktree.sh create <task> <worker1> [worker2 ...] --base main
scripts/swarm-worktree.sh status <task>
scripts/swarm-worktree.sh merge <task> --into <branch>
scripts/swarm-worktree.sh cleanup <task> --delete-branches
```

## Verify

Run `make verify` before claiming done. It validates every `SKILL.md`, the
plugin and marketplace manifests (Cursor, Claude, Antigravity),
smoke-tests the Bash installer, runs the swarm worktree tests, runs
the test-integrity checker plus its suite, runs the harness tests, and
checks that `/harness` still works after a project skill install, and
runs the `/l-harness` helper tests.

Recommended extra check: `scripts/check-test-integrity.sh`.

## Invocation

User-invoked skills set `disable-model-invocation: true` and
`policy.allow_implicit_invocation: false` in `agents/openai.yaml`.
Model-invoked skills omit both and keep trigger phrasing in `description`.

`/harness` and `/l-harness` run `AGENT_CMD` / `EVAL_CMD` through bash,
export `$HARNESS_PROMPT` from an absolute skill path, time-limit each
round, and write `docs/specs/<task>.harness-log.jsonl`. Exit 4 means the
wall-clock budget ran out.
