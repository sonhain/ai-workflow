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
Size **S** skips obligation ceremony. Size **L** also reads
`docs/specs/<task>.state.md` and `docs/obligations.md`.

## Test integrity (all sizes, including S)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule is unconditional. It is not gated on `docs/obligations.md`. Never unilaterally decide that "the spec changed" and then edit an existing test.

Execute the plan task by task:

1. Write a failing test first. New test files are allowed.
2. Fix the production code until green. Never modify an existing failing
   test to make it pass. If an existing test looks wrong, stop and wait
   for explicit human approval.
3. Make a small commit.

Call the Skill tool with `tdd` where possible, at pre-agreed seams. Use
Superpowers-style TDD for higher-risk work.

If something is not in the spec, stop and ask. Do not guess.

## Size L

1. Split into phases. At the end of each phase, write state to
   `docs/specs/<task>.state.md` (what's done, what's left, decisions made),
   then start a fresh chat that reads that state file.
2. Use a Ralph Loop (repeat production-code fixes until tests pass) only
   for well-tested, low-risk mechanical work: bulk migrations, adding
   tests, mechanical refactors. The loop must never edit, skip, or weaken
   an existing test.
3. Call the Skill tool with `long-horizon-coding` when
   `docs/obligations.md` exists.

Use [state-template.md](./state-template.md) for the state file.

## After implementation

Run typechecking regularly, single test files regularly, and the full test
suite once at the end. Then tell the user to run `/verify` (Step 4). Do not
start independent review until verify is green.

When the user wants the later gates, point them to `/independent-review`,
`/human-approval`, and `/compound`.
