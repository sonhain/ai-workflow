---
name: grill-to-doc
description: "Interview one question at a time, then write a one-page spec to docs/specs/<task>.md."
disable-model-invocation: true
---

# Step 1: Grill-to-doc

Interview the user **one question at a time** until no ambiguity remains.
Do not write code.

Call the Skill tool with `grilling`. When this is a working directory, also
call the Skill tool with `domain-modeling` if glossary terms or ADRs need
sharpening.

## Spec file

Write a concise spec, one page max, to `docs/specs/<task>.md` covering:

- Goal
- Out of scope
- Testable acceptance criteria
- Risks
- Related files or modules

Use [spec-template.md](./spec-template.md) as the starting shape.

## Obligations (size M/L)

Size S skips this. For size **M** when the task touches existing modules,
and for every size **L** task: if `docs/obligations.md` exists, read it
and list in the spec, before any code is written, which obligations this
task **adds**, **revises** (`revised by O-n`), or **retires**
(`retired by O-n`).

## Gate

Every acceptance criterion must be translatable into a concrete test. If it
cannot, it is not clear enough: keep grilling.

Stop after the spec is written. Tell the user to run `/plan` next.
