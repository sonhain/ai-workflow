---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
disable-model-invocation: true
---

Implement the work described by the user in the spec or tickets.

If the user passes a ticket reference, fetch it (and its spec, if any) from the issue tracker and state its title before starting. If the reference is ambiguous, ask.

Call the Skill tool with "tdd" where possible, at pre-agreed seams.

If `docs/obligations.md` exists, or this work continues behavior accepted in an earlier session, call the Skill tool with "long-horizon-coding". Re-run every active obligation check before claiming done. Update `docs/obligations.md` in the same commit as the code change. Never edit a red obligation's test expectation unless the requirement itself changed in this unit and the record says so.

Run typechecking regularly, single test files regularly, and the full test suite once at the end. Then run the project's verify command (`make verify`, `pnpm verify`, or the repo equivalent). Report static/lint, build, tests, and runtime as separate stages.

Once done, commit your work to the current branch.

Then call the Skill tool with "code-review" to review all commits made in this session. Commit any fixes on top.

When the user wants to close the loop, tell them to run `/retro` and `/compound`.
