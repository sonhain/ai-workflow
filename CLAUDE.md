# Project Rules & Context

> Keep this file concise (under 150 lines). Prune outdated or duplicate rules every 2–4 weeks.

## Quy tắc dự án

- Trước khi báo xong phải chạy `make verify` và xanh.
- Không sửa ngoài phạm vi spec. Gặp điều không rõ thì dừng và hỏi.
- Mỗi task một nhánh, commit nhỏ, viết test trước.
- Spec nằm ở `docs/specs/<task>.md`.
- Obligation record nằm ở `docs/obligations.md`: chạy lại mọi obligation `active` trước khi báo xong, cập nhật trong cùng commit khi thêm/sửa/bỏ hành vi, không sửa expectation của test đỏ trừ khi yêu cầu đổi rõ ràng.
- Trước khi dừng giữa chừng/handoff, cập nhật `docs/checkpoint.md`.
- Skill source of truth là `skills/`. Không đặt `SKILL.md` ở cấp bucket.
- Plugin manifests: `.claude-plugin/` và `.cursor-plugin/` phải liệt kê đủ mọi skill trong `skills/`.

## Tech Stack & Commands

- **Stack**: Agent Skills repository (Markdown skills + install/verify scripts)
- **Verify**: `make verify` (`python3 scripts/check-skills.py` gồm skill + plugin manifests, rồi installer smoke test)

## Project Architecture

```text
.
├── skills/engineering|productivity   # nguồn skill duy nhất
├── templates/                        # mẫu cho repo áp dụng workflow
├── scripts/                          # install + validation
├── docs/obligations.md               # sổ hành vi đã chấp nhận
├── docs/checkpoint.md                # handoff
└── .claude/commands/                 # wrapper Claude Code cũ
```

## Daily loop

`/grill-with-docs` -> `/implement` -> `/code-review` -> `/retro` / `/compound`.
Dùng `/long-horizon-coding` khi làm việc nhiều phiên.

## Lessons Learned (Compound)

<!-- Chỉ thêm tối đa 1–3 dòng cụ thể, kiểm tra được cho lỗi mang tính hệ thống. Prune định kỳ mỗi 2–4 tuần. -->
