---
name: human-approval
description: "Stop for the human to read the diff and run the main flow in dev."
disable-model-invocation: true
---

# Step 6: Final Human Approval

Stop. The human reads the diff and manually runs the main flow in dev.

This step is mandatory for changes touching money, permissions/auth, or
real data.

Do not claim the task is done, and do not start `/compound`, until the
human approves or lists remaining issues.

If the human finds issues, return to the coding session, fix them, then
re-run `/verify`.
