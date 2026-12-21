---
name: s
description: "Size S shortcut: implement, verify, then optional compound."
disable-model-invocation: true
---

# /s — Size S

Small bug fix, minor UI tweak, or work under 30 minutes. Skip spec, plan,
and obligation ceremony.

1. Create a small branch.
2. Write a failing test or reproduction.
3. Fix until green. Make a small commit. Call the Skill tool with `tdd`
   if the change is more than a one-line tweak.
4. Run `make verify` or `pnpm verify`. Stop unless it is green.
5. Optionally run the Step 7 compound close: at most 3 verifiable lessons.
   Skip compound if nothing systemic happened.

Do not write `docs/specs/<task>.md` unless the user asks.
