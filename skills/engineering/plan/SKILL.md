---
name: plan
description: "Read the spec and code, then write an approved task plan to docs/specs/<task>.plan.md."
disable-model-invocation: true
---

# Step 2: Plan

Use Plan Mode. Do not write code.

1. Read `docs/specs/<task>.md` and the relevant code. If Step 1 was
   skipped, or the spec has no obligations section, and the task is size
   **M** (touching existing modules) or **L**: read `docs/obligations.md`
   when present and add to the spec which obligations this task **adds**,
   **revises** (`revised by O-n`), or **retires** (`retired by O-n`).
   Size S skips this.
2. Break the work into small tasks, each 5 to 30 minutes.
3. For each task, name the files to modify and the test that proves it is
   done.
4. Save the plan to `docs/specs/<task>.plan.md`.

Use [plan-template.md](./plan-template.md) as the starting shape.

## Size L

Also write `docs/specs/<task>.features.json` from
[templates/features-template.json](../../../templates/features-template.json).
Each feature has `id`, `description`, `steps` (non-empty strings), and
`"passes": false`. Do not set `passes` to true in the plan. With **2+
features**, the root must be
`{"features":[...],"invariants":[...]}` with at least one invariant
(`id`, `description`, `features` ≥2 ids, `test` command). Write invariant
tests at plan/Gate 1 time. A single-feature file may still be a top-level
array. For parallel harness work, add `depends_on` (feature IDs), `files`
(expected edited-file globs), and optional positive-integer `priority`.
Split shared registration files into a separate feature where possible.
Omitting either `depends_on` or `files` keeps that feature in legacy
sequential order. Before asking for approval, validate it with
`node <harness-skill-dir>/scripts/verify-contract.mjs docs/specs/<task>.features.json`,
then generate `docs/specs/<task>.flow.md` with
`node <harness-skill-dir>/scripts/diagram.mjs <task>` (or
`run-l-harness.sh --diagram <task>` / `harness.sh <task> --diagram`) so
the human sees dependencies and invariants at Gate 1.

Example:

```json
[
  {
    "id": "F1",
    "description": "Add a todo",
    "steps": [
      "Run the add command and confirm it exits 0",
      "List todos and confirm the new title appears"
    ],
    "passes": false
  }
]
```

## Gate

The human reviews and approves the plan. This is the cheapest point to
catch a wrong direction. Do not start `/implement` until the plan is
approved.
