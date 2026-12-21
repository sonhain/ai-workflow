---
name: plan
description: "Read the spec and code, then write an approved task plan to docs/specs/<task>.plan.md."
disable-model-invocation: true
---

# Step 2: Plan

Use Plan Mode. Do not write code.

1. Read `docs/specs/<task>.md` and the relevant code.
2. Break the work into small tasks, each 5 to 30 minutes.
3. For each task, name the files to modify and the test that proves it is
   done.
4. Save the plan to `docs/specs/<task>.plan.md`.

Use [plan-template.md](./plan-template.md) as the starting shape.

## Gate

The human reviews and approves the plan. This is the cheapest point to
catch a wrong direction. Do not start `/implement` until the plan is
approved.
