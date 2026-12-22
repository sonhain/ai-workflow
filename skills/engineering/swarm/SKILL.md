---
name: swarm
description: "Fan out bounded multi-agent work: parallel build, research, review, or competing approaches."
disable-model-invocation: true
---

# /swarm — Multi-agent orchestration

Coordinate a bounded swarm. You are the **coordinator**. Workers execute
one scoped job and report back. Only you integrate, verify, and update
project state.

Use `/swarm` when the work splits cleanly across independent tracks,
hypotheses, review lenses, or competing designs. Stay sequential when
files, contracts, or decisions overlap.

## Modes

Pick exactly one mode before fanning out.

### 1. Parallel Build (Divide & Conquer)

Split independent tasks or modules with **disjoint file ownership**.
Each worker implements one track in its own isolated git worktree:

```bash
scripts/swarm-worktree.sh create <task> <worker1> [worker2 ...] --base <ref>
```

Worktrees live at `.worktrees/<task>/<worker>` on branches
`swarm/<task>/<worker>`. A worker edits only the files it owns, writes
tests first, and commits on its worker branch.

### 2. Parallel Research / Exploration

Fan out N **read-only** workers. Each inspects a different subsystem,
hypothesis, or document set and returns a structured summary. No
worktree is required. Workers do not edit the repo.

Each summary includes: question, sources, findings, open risks, and
confidence.

### 3. Parallel Review / Verification

Fan out independent **read-only** reviewers, one lens each:

- spec conformance
- security and edge cases
- architecture and performance
- test quality

Reviewers do not edit code. Aggregate findings by lens. Do not collapse
distinct lenses into a single ranked list.

### 4. Competing Approaches (Race)

Give 2-3 workers the same hard design or bug. Each solves it
independently in an isolated worktree. Evaluate every candidate against
the spec and `make verify` (or the repo verify command). Pick the best
solution, or graft a clearly better piece from a runner-up. Discard the
losing worktrees after the choice is recorded.

Race is the only mode where workers may touch the same files, and only
because each worker has its own worktree.

## Guardrails

1. **Disjoint ownership.** Before Parallel Build, write a table of
   worker → files/modules. Two workers never edit the same file except
   in Race mode on isolated worktrees. Shared contracts (APIs, types,
   schemas) stay with the coordinator or a single owner.
2. **Bounded fan-out.** Default to 2-4 workers. Warn the user and get
   confirmation before exceeding 4. Every worker gets scope, acceptance
   criteria, and a stop condition.
3. **Coordinator-only integration.** Workers never merge to `main`,
   never push, and never skip tests. You merge worker branches in a
   declared order, resolve boundary glue, update
   `docs/specs/<task>.state.md` and `docs/obligations.md` when those
   files apply, then run the single verification gate (`make verify` or
   `/verify`).
4. **No cheating tests.** Never edit, delete, skip, or weaken a failing
   test to force green. Changing an existing test expectation requires
   **explicit human approval**, not an agent-inferred spec change.

If a worker needs a file it does not own, it stops and reports. You
re-slice ownership or take the glue yourself.

## Coordinator loop

1. Read the spec, plan, and current branch. Choose the mode.
2. Write the fan-out plan: workers, ownership or lens, acceptance
   criteria, stop conditions, merge order.
3. For Build or Race, create worktrees with
   `scripts/swarm-worktree.sh create`. For Research or Review, skip
   worktrees.
4. Launch workers in parallel using the host mapping below. Give each
   worker only its scope, owned paths, and the spec pointer.
5. Collect reports. Reject any Build/Race worker that edited files
   outside its ownership or left tests red.
6. Integrate:
   - Build: `scripts/swarm-worktree.sh merge <task> --into <branch>`
   - Race: merge or cherry-pick only the chosen solution
   - Research/Review: no merge
7. Apply coordinator-only glue, update state/obligations when
   applicable, then run `/verify`.
8. `scripts/swarm-worktree.sh cleanup <task> --delete-branches` after a
   successful merge. Keep worktrees if verify is still red.

Useful helper commands:

```bash
scripts/swarm-worktree.sh status [task]
scripts/swarm-worktree.sh merge <task> [--into <branch>]
scripts/swarm-worktree.sh cleanup <task> [--delete-branches] [--force]
```

`merge` stops on the first conflict and prints recovery steps. Never
force-push. Never discard uncommitted work.

## Worker brief

Every worker prompt includes:

- mode and worker name
- owned files or read-only lens
- acceptance criteria and stop condition
- worktree path and branch, when used
- instruction to stay inside ownership, keep tests honest, never edit an
  existing test without explicit human approval, and report files
  changed, tests run, and leftover risks

Workers return a short report. They do not open PRs or merge.

## Cross-tool mapping

| Host | How to run `/swarm` |
| --- | --- |
| Cursor | Invoke `/swarm`. Fan out with parallel agents or subagents. Build/Race workers `cd` into their `.worktrees/<task>/<worker>` checkout. |
| Claude Code | Invoke `/swarm`. Use Task subagents or Agent Teams. Create worktrees with `scripts/swarm-worktree.sh`; Claude Code worktrees are also fine if they use the same `swarm/<task>/<worker>` branches. |
| Google Antigravity | Invoke the `swarm` skill and spawn subagents, one per worker, with the brief above. |
| Codex | Invoke the `swarm` skill. Use parallel agents when the host allows; otherwise run isolated worktree workers one after another. |
| GitHub Copilot | Invoke the `swarm` skill in agent mode. Parallelize when the host supports multiple agents; keep the same ownership and worktree rules. |

If a host cannot run workers in parallel, keep the same isolation and
coordinator rules and execute workers sequentially.

## After the swarm

Point the user at `/verify`. Do not start `/independent-review` until
verify is green. Size L still writes `docs/specs/<task>.state.md`.
