# Project Rules & Context

> Keep this file concise (under 150 lines). Prune outdated or duplicate rules every 2–4 weeks.

## Quy tắc dự án

- Trước khi báo xong phải chạy `make verify` (hoặc `pnpm verify`) và xanh.
- Không sửa ngoài phạm vi spec. Gặp điều không rõ thì dừng và hỏi.
- Mỗi task một nhánh, commit nhỏ, viết test trước.
- Spec nằm ở `docs/specs/<task>.md`.
- Obligation record nằm ở `docs/obligations.md`: chạy lại mọi obligation `active` trước khi báo xong, cập nhật trong cùng commit khi thêm/sửa/bỏ hành vi, không sửa expectation của test đỏ trừ khi yêu cầu đổi rõ ràng.
- Trước khi dừng giữa chừng/handoff, cập nhật `docs/checkpoint.md`.

## Tech Stack & Commands

- **Stack**: Next.js / NestJS *(hoặc Go/Gin — cập nhật theo repo)*
- **Verify**: `make verify` (hoặc `pnpm verify`: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`)

## Project Architecture

```text
.
├── CLAUDE.md                 # Luật cho agent + mục Lessons Learned (Compound)
├── Makefile                  # Lệnh verify duy nhất (dùng chung local & CI)
├── .gitlab-ci.yml            # GitLab CI chạy verify trên merge request
├── docs/
│   ├── specs/                # Spec và plan của từng task
│   ├── obligations.md        # Sổ theo dõi các hành vi đã chấp nhận
│   └── checkpoint.md         # Ghi chú handoff khi dừng giữa chừng
├── .claude/
│   ├── commands/             # Slash commands: grill, plan, implement, compound
│   ├── agents/reviewer.md    # Subagent review độc lập
│   └── skills/
│       └── long-horizon-coding/SKILL.md  # Skill làm việc dài hạn nhiều phiên
└── .ai/                      # Mẫu plan tạm gọn nhẹ (tùy chọn)
    ├── plan-template.md
    └── plans/
```

## Core Coding Conventions

1. **Functional & declarative**: Prefer functional, declarative patterns and pure functions over imperative logic; use the `function` keyword for React components.
2. **TypeScript strict mode**: Enable `strict: true`; prefer `interface` for object shapes, use type guards for `null`/`undefined`, and avoid `any`.
3. **Formatting**: Use tabs for indentation, single quotes, no semicolons, trailing commas in multiline literals, spaces after keywords and around infix operators, and an 80-character line limit.
4. **Naming conventions**: Use `PascalCase` for components/types/interfaces, `kebab-case` for files/directories, `camelCase` for variables/functions/hooks/props, and `UPPERCASE` for constants/env vars.
5. **Semantic prefixes**: Prefix event handlers with `handle`, booleans with verbs (`is`, `has`, `can`), and custom hooks with `use`. Use full words (except `err`, `req`, `res`, `props`, `ref`).
6. **Equality & control flow**: Always use strict equality (`===`), keep `else` on the same line as `}`, and use curly braces for multi-line `if` blocks.
7. **Error handling**: Always handle error parameters in callbacks, validate inputs at boundaries (e.g., Zod), and never silently swallow errors.
8. **Testing**: Follow Arrange-Act-Assert, mock external dependencies, and keep tests focused on behavior rather than implementation details.

## Lessons Learned (Compound)

<!-- Chỉ thêm tối đa 1–3 dòng cụ thể, kiểm tra được cho lỗi mang tính hệ thống. Prune định kỳ mỗi 2–4 tuần. -->
