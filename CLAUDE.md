# Project Rules & Context

> Keep this file concise (under 150 lines). Prune monthly.

## Test integrity (all sizes, including S)

After a test fails, NEVER edit, delete, skip (`.skip`/`.only`/`xit`/`xdescribe`), or weaken an existing test file (`tests/**`, `**/__tests__/**`, `*.test.*`, `*.spec.*`, `*_test.*`, snapshots) to make it pass. Only fix **production code**. If you believe an existing test is wrong or outdated, **STOP**, report the failing output and your reasoning, and wait for **explicit human approval** before touching any existing test file.

This rule is unconditional. It is not gated on `docs/obligations.md`. Never unilaterally decide that "the spec changed" and then edit an existing test.

## Canonical workflow (Steps 0-7)

Shortcuts: `/s`, `/m`, `/l`, `/l-harness`. `/size-task` points at `/s`, `/m`, or `/l`.

0. `/size-task` — S: `3 -> 4 -> 7`. M: `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7`. L: same as M, plus `docs/specs/<task>.state.md` and `/long-horizon-coding`. Size L multi-feature work may run `/harness`. `/l-harness` runs size L plus the harness loop with two human gates.
1. `/grill-to-doc` — one question at a time; write `docs/specs/<task>.md`. Gate: every acceptance criterion maps to a test.
2. `/plan` — save `docs/specs/<task>.plan.md`. Gate: human approves the plan.
3. `/implement` — failing test first, small commits. If it is not in the spec, stop and ask.
4. `/verify` — `make verify`. Gate: must be green before Step 5.
5. `/independent-review` — fresh session, spec + committed and uncommitted diff vs `main`, six criteria, no code edits, max 2 rounds.
6. `/human-approval` — human reads the diff and runs the main flow. Mandatory for money, auth, or real data.
7. `/compound` — at most 3 verifiable lessons; update or delete the spec.

`/swarm` — bounded multi-agent parallel build, research, review, or race. Size L tasks with 2+ independent tracks may use it before `/verify`. Helper: `scripts/swarm-worktree.sh`.

## Quy tắc dự án

- Trước khi báo xong phải chạy `make verify` và xanh.
- Không sửa ngoài phạm vi spec. Gặp điều không rõ thì dừng và hỏi.
- Mỗi task một nhánh, commit nhỏ, viết test trước.
- Spec / plan / state: `docs/specs/<task>.md`, `.plan.md`, `.state.md`.
- Obligation record: `docs/obligations.md`. Size S bỏ qua ceremony. Size M/L: spec ghi adds/revises/retires; `/verify` chạy obligation `active`; `/compound` cập nhật record trong commit cuối.
- Trước khi dừng giữa chừng/handoff, cập nhật `docs/checkpoint.md`.
- Skill source of truth là `skills/`. Plugin manifests (`.cursor-plugin/`, `.claude-plugin/`, `.antigravity-plugin/`) phải liệt kê đủ mọi skill và cùng version.

## Verify

- **Verify**: `make verify`
- **Test integrity**: `scripts/check-test-integrity.sh`
- **Swarm worktrees**: `scripts/swarm-worktree.sh create|status|merge|cleanup`

## Lessons Learned (Compound)

<!-- Tối đa 3 dòng mỗi phiên. Review CLAUDE.md hàng tháng để prune. -->
- Feature `integration`/`ui` trong `features.json` bắt buộc có `acceptance_steps` và verdict `PASS` phải kèm `evidence` + `negative_check`; bước `MANUAL:` bắt buộc `needs_human: true` và evaluator không được tự bật `passes: true`.
- Khi mở rộng schema `features.json`, luôn mặc định `kind: "unit"` và `needs_human: false` để giữ tương thích ngược với fixture/test cũ.
