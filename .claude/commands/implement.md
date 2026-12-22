Run `/implement` when that skill is installed. Otherwise follow
docs/specs/<task>.plan.md task by task: failing test first, fix the
production code until green, small commits. Never edit, delete, skip, or
weaken an existing test file to make a failing test pass. If you believe
an existing test is wrong, STOP, report the failing output, and wait for
explicit human approval. If something is not in the spec, stop and ask.
For size L, update docs/specs/<task>.state.md at each phase boundary.
Finish with `/verify`.
