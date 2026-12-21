# From Tasks to Projects

Source: *From Tasks to Projects: Long-Horizon Software Engineering Agents*,
arXiv:2612.21569 (survey).

This file holds paper notes that would bloat `SKILL.md`. The skill itself
stays operational: obligation record, same-commit requirement updates, two
reported ratios, staged verification, and session checkpoints.

## Why the record exists

Issue-style benchmarks reset the repository before each task. Sequential
project work does not. Building on the agent's own earlier patches exposes
regressions that a fresh snapshot hides.

The survey reports that keeping a long conversation did not close that gap.
Persisted project state (obligations, checkpoints, specs) is the recovery
mechanism, not transcript length.

## Two numbers

- **Retained functionality** asks whether previously accepted behavior still
  holds.
- **Conformance** asks whether the currently required set is satisfied,
  including work that was never finished.

A green new-task suite can raise neither number.

## Stages vs chains

Stage-level success (lint, build, tests, runtime) can look healthy while
finished chains stay rare. Report stages separately, and treat a unit as
closed only when every required stage for that unit has passed.

## What not to copy into SKILL.md

Do not paste long benchmark tables into the skill body. Quote a figure only
when it changes an operational rule, and keep the citation here.
