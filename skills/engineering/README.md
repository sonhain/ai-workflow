# Engineering

Skills I use daily for code work.

## User-invoked

Reachable only when you type them (Claude Code: `disable-model-invocation: true`; Codex: `policy.allow_implicit_invocation: false` in `agents/openai.yaml`).

- **[s](./s/SKILL.md)**: Size S shortcut. Implement, verify, optional compound.
- **[m](./m/SKILL.md)**: Size M shortcut. Gated Steps 1-7, with resume.
- **[l](./l/SKILL.md)**: Size L shortcut. Gated Steps 1-7 plus phases and obligations.
- **[l-harness](./l-harness/SKILL.md)**: Size L plus the harness loop, with two mandatory human gates.
- **[harness](./harness/SKILL.md)**: Autonomous long-horizon loop with an independent evaluator for size L multi-feature work.
- **[swarm](./swarm/SKILL.md)**: Bounded multi-agent parallel build, research, review, or competing approaches.
- **[ask-workflow](./ask-workflow/SKILL.md)**: Ask which skill or flow fits your situation. A router over the canonical 0-7 hybrid workflow.
- **[size-task](./size-task/SKILL.md)**: Step 0. Triage a task as S, M, or L and point at `/s`, `/m`, or `/l`.
- **[grill-to-doc](./grill-to-doc/SKILL.md)**: Step 1. Interview one question at a time, then write `docs/specs/<task>.md`.
- **[plan](./plan/SKILL.md)**: Step 2. Write `docs/specs/<task>.plan.md` and wait for human approval.
- **[ask-matt](./ask-matt/SKILL.md)**: Ask which skill or flow fits your situation. The original engineering router from `mattpocock/skills`.
- **[grill-with-docs](./grill-with-docs/SKILL.md)**: Grilling session that also builds your project's domain model, sharpening terminology and updating `GLOSSARY.md` and ADRs inline.
- **[triage](./triage/SKILL.md)**: Move issues through a state machine of triage roles.
- **[improve-codebase-architecture](./improve-codebase-architecture/SKILL.md)**: Scan a codebase for deepening opportunities, present them as a visual HTML report, then grill through whichever one you pick.
- **[setup-ai-workflow](./setup-ai-workflow/SKILL.md)**: Configure this repo for the workflow (issue tracker, triage labels, domain docs, obligation record, checkpoint). Run once per repo.
- **[setup-matt-pocock-skills](./setup-matt-pocock-skills/SKILL.md)**: Original tracker and domain-doc setup from `mattpocock/skills`. Kept so existing references keep working.
- **[to-spec](./to-spec/SKILL.md)**: Turn the current conversation into a spec and publish it to the issue tracker.
- **[to-tickets](./to-tickets/SKILL.md)**: Break any plan, spec, or conversation into a set of tracer-bullet tickets, each declaring its blocking edges, whether as text in a local file or as native blocking links on a real tracker.
- **[implement](./implement/SKILL.md)**: Step 3. Test-first implementation from a spec or plan, with size-L state files.
- **[verify](./verify/SKILL.md)**: Step 4. Run the single verify command. Gate: must be green.
- **[independent-review](./independent-review/SKILL.md)**: Step 5. Fresh-session review of spec + diff. Do not edit code.
- **[human-approval](./human-approval/SKILL.md)**: Step 6. Stop for the human to read the diff and run the main flow.
- **[implement-spec](./implement-spec/SKILL.md)**: Implement a whole spec on one integration branch. Works the tickets as a task graph, running implementer subagents across the ready frontier for maximum concurrency, then closes out with `/code-review`.
- **[wayfinder](./wayfinder/SKILL.md)**: Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on the issue tracker, resolved one at a time until the way to the destination is clear.
- **[retro](./retro/SKILL.md)**: Suggest improvements to the coding agent's environment (navigation, automated checks, coding standards, steering files, tooling) after a session, most severe first.
- **[compound](./compound/SKILL.md)**: Step 7. Capture at most 3 verifiable lessons and update or delete the spec.

## Model-invoked

Model- or user-reachable (rich trigger phrasing so the model can reach for them).

- **[prototype](./prototype/SKILL.md)**: Build a throwaway prototype to answer a design question: a single shareable HTML file for state/logic, or several toggleable UI variations.

- **[diagnosing-bugs](./diagnosing-bugs/SKILL.md)**: Disciplined diagnosis loop for hard bugs and performance regressions: build a feedback loop that goes red on this bug → minimise → hypothesise → instrument → fix → regression-test.
- **[research](./research/SKILL.md)**: Investigate a question against high-trust primary sources and capture the findings as a cited Markdown file in the repo, run as a background agent.
- **[tdd](./tdd/SKILL.md)**: Test-driven development with a red-green-refactor loop. Builds features or fixes bugs one vertical slice at a time.
- **[domain-modeling](./domain-modeling/SKILL.md)**: Actively build and sharpen a project's domain model by challenging terms, stress-testing with scenarios, and updating `GLOSSARY.md` and ADRs inline.
- **[codebase-design](./codebase-design/SKILL.md)**: Shared discipline and vocabulary for designing deep modules: small interfaces, clean seams, testable through the interface.
- **[code-review](./code-review/SKILL.md)**: Two-axis review of the diff since a fixed point: **Standards** (does it follow the repo's coding standards, plus a Fowler smell baseline?) and **Spec** (does it faithfully implement the originating issue/spec?), run as parallel sub-agents.
- **[pr](./pr/SKILL.md)**: The shape a pull request body should take: a summary as the smallest visual that makes the change clear, before/after evidence that it works, and a merge-danger call (one-way or two-way door, plus blast radius).
- **[wizard](./wizard/SKILL.md)**: Generate an interactive bash wizard that walks a human through steps only they can perform: provisioning infrastructure, setting up credentials or CI secrets, walking an unfamiliar third-party dashboard, or running a one-off migration or cutover.
- **[long-horizon-coding](./long-horizon-coding/SKILL.md)**: Keep previously accepted behavior working across sessions with an obligation record, staged verification, and checkpoints.
