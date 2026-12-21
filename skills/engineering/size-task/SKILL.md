---
name: size-task
description: "Triage a coding task as size S, M, or L and name the steps to run."
disable-model-invocation: true
---

# Step 0: Triage / Size Task

Spend about 30 seconds. Do not write code.

Classify the request:

| Size | When | Steps |
| --- | --- | --- |
| **S** | Small bug fix, minor UI change, under 30 minutes | `3 -> 4 -> 7` |
| **M** | Normal feature, 1 to 3 hours | `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7` |
| **L** | Multi-hour or multi-day, or touches auth, money, data, or multiple modules | Same as M, plus phased execution |

For size **L**:

- Persist phase state to `docs/specs/<task>.state.md` during Step 3.
- Call the Skill tool with `long-horizon-coding` and keep
  `docs/obligations.md` current.

## Output

- Size: S, M, or L
- Why that size
- Exact next skill: `/implement` for S, `/grill-to-doc` for M or L
- Task slug for `docs/specs/<task>.*`
