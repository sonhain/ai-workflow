---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
disable-model-invocation: true
---

# Step 3: Test-first + Implement

Implement the work described by the user in the spec, plan, or tickets.

If the user passes a ticket reference, fetch it (and its spec, if any) from
the issue tracker and state its title before starting. If the reference is
ambiguous, ask.

Work on a dedicated branch, or a git worktree when running parallel tasks.

Read `docs/specs/<task>.md` and, when present, `docs/specs/<task>.plan.md`.
If size L, also read `docs/specs/<task>.state.md` and
`docs/obligations.md`.

Execute the plan task by task:

1. Write a failing test first.
2. Implement until green.
3. Make a small commit.

Call the Skill tool with `tdd` where possible, at pre-agreed seams. Use
Superpowers-style TDD for higher-risk work.

If something is not in the spec, stop and ask. Do not guess.

If `docs/obligations.md` exists, or this work continues behavior accepted
in an earlier session, call the Skill tool with `long-horizon-coding`.
Re-run every active obligation check before claiming done. Update
`docs/obligations.md` in the same commit as the code change. Never edit a
red obligation's test expectation unless the requirement itself changed in
this unit and the record says so.

## Size L

1. Split into phases. At the end of each phase, write state to
   `docs/specs/<task>.state.md` (what's done, what's left, decisions made),
   then start a fresh chat that reads that state file.
2. Use a Ralph Loop (loop until tests pass) only for well-tested, low-risk
   mechanical work: bulk migrations, adding tests, mechanical refactors.

Use [state-template.md](./state-template.md) for the state file.

## After implementation

Run typechecking regularly, single test files regularly, and the full test
suite once at the end. Then tell the user to run `/verify` (Step 4). Do not
start independent review until verify is green.

When the user wants the later gates, point them to `/independent-review`,
`/human-approval`, and `/compound`.
