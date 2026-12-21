# AI Coding Agent Workflow

Bộ khung gọn nhẹ để áp dụng flow AI coding vào dự án thực tế: kết hợp **Explore → Plan → Code → Independent Review** với vòng lặp **Compound**, cộng thêm bộ lệnh Claude Code (`/grill`, `/plan`, `/implement`, `/compound`), subagent `reviewer` độc lập và một cổng kiểm tra `verify` dùng chung cho local lẫn GitLab CI.

## Cấu trúc thư mục

```text
ai-workflow/
├── CLAUDE.md                 # Luật cho agent + mục Lessons Learned (Compound)
├── Makefile                  # Lệnh verify duy nhất cho local & CI
├── .gitlab-ci.yml            # Job GitLab CI chạy verify trên merge request
├── .gitignore                # Bỏ qua .ai/plans/*.md (giữ .gitkeep)
├── docs/
│   ├── specs/                # Spec (<task>.md) và plan (<task>.plan.md) của từng task
│   │   └── .gitkeep
│   ├── obligations.md        # Sổ theo dõi hành vi đã chấp nhận (active/revised/retired)
│   └── checkpoint.md         # Mẫu ghi chú handoff trước khi ngắt phiên
├── .claude/
│   ├── commands/
│   │   ├── grill.md          # Bước 1: hỏi vặn & chốt spec
│   │   ├── plan.md           # Bước 2: chia task nhỏ 5–30 phút
│   │   ├── implement.md      # Bước 3: test trước, code đến khi xanh
│   │   └── compound.md       # Bước 7: rút bài học & đồng bộ/xóa spec
│   ├── agents/
│   │   └── reviewer.md       # Bước 5: subagent review độc lập
│   └── skills/
│       └── long-horizon-coding/
│           └── SKILL.md      # Skill duy trì dự án qua nhiều phiên (arXiv:2612.21569)
└── .ai/                      # Mẫu plan tạm gọn nhẹ (tùy chọn cho workflow nhanh)
    ├── plan-template.md
    └── plans/
        └── .gitkeep
```

## Lệnh `verify` duy nhất (Bước 4)

Agent và GitLab CI dùng chung một chuẩn kiểm tra qua [Makefile](Makefile) và [.gitlab-ci.yml](.gitlab-ci.yml).

- **Next.js / NestJS** (hoặc thêm vào `package.json`):
  ```json
  "verify": "pnpm lint && pnpm typecheck && pnpm test && pnpm build"
  ```
- **Go / Gin** (bỏ comment recipe Go trong `Makefile`):
  ```makefile
  verify:
  	go vet ./...
  	golangci-lint run
  	go test ./...
  	go build ./...
  ```
- **Monorepo (frontend + backend):** mỗi bên có một lệnh riêng, hoặc một lệnh `verify` ở gốc gọi cả hai.

## Slash Commands & Subagent (Claude Code)

| Lệnh / Agent | File | Vai trò |
| --- | --- | --- |
| `/grill <mô tả>` | `.claude/commands/grill.md` | Hỏi vặn từng câu đến khi hết mơ hồ, ghi spec ≤ 1 trang vào `docs/specs/<tên-task>.md`. |
| `/plan` | `.claude/commands/plan.md` | Đọc spec và code liên quan, chia task 5–30 phút, ghi `docs/specs/<tên-task>.plan.md`. |
| `/implement` | `.claude/commands/implement.md` | Test fail trước, code đến xanh, commit nhỏ; gặp điểm ngoài spec thì dừng hỏi; xong chạy `verify`. |
| `reviewer` (subagent) | `.claude/agents/reviewer.md` | Chạy ở context riêng, đọc spec và `git diff main...HEAD`, liệt kê lỗi theo mức độ kèm file/dòng. Không sửa code. |
| `/compound` | `.claude/commands/compound.md` | Rút tối đa 3 dòng bài học cụ thể cho `CLAUDE.md`, cập nhật hoặc xóa spec. |

### Ví dụ chạy một task thực tế (cỡ M)

1. `/grill thêm quyền xem báo cáo cho role Supervisor` → xuất `docs/specs/report-permission.md` (đọc, sửa, chốt).
2. `/plan` → xuất `docs/specs/report-permission.plan.md` (duyệt trước khi code).
3. `/implement` → làm từng task, test trước, commit nhỏ.
4. `make verify` (hoặc `pnpm verify`) → xanh mới đi tiếp.
5. *"Dùng subagent reviewer review diff so với spec"* → sửa lỗi và verify lại (tối đa 2 vòng).
6. Tự đọc diff và chạy thử trên môi trường dev (bắt buộc với logic nhạy cảm như phân quyền).
7. `/compound` → thêm tối đa 3 dòng vào `CLAUDE.md`, cập nhật hoặc xóa spec.

## Long-Horizon Coding (Dự án nhiều phiên)

Khi làm việc nối tiếp qua nhiều phiên trên cùng repo, không dựa vào lịch sử chat làm trạng thái dự án. Áp dụng skill [.claude/skills/long-horizon-coding/SKILL.md](.claude/skills/long-horizon-coding/SKILL.md):

- **Obligation Record ([docs/obligations.md](docs/obligations.md)):** Mỗi hành vi đã chấp nhận là một dòng kèm lệnh kiểm tra (`check`). Cập nhật **trong cùng commit** với code; khi đổi/bỏ yêu cầu phải ghi rõ `revised by O-n` / `retired by O-n`. Trước khi báo xong, chạy lại **mọi** obligation `active` và không sửa expectation của test đỏ nếu yêu cầu không đổi.
- **Checkpoint trước khi handoff ([docs/checkpoint.md](docs/checkpoint.md)):** Trước khi ngắt phiên hoặc compact context, ghi lại nhánh hiện tại, phần đã sửa, trạng thái bảng obligation, các check còn đỏ và lệnh chính xác cần chạy tiếp.
- **Báo cáo 2 chỉ số riêng biệt** (thay vì chỉ nói *"all tests pass"*):
  - **Retained functionality** = số obligation `active` còn xanh / tổng số obligation `active` có check.
  - **Conformance** = số hành vi hiện hành đã đạt / tổng số hành vi hiện hành được yêu cầu (kể cả phần chưa làm).

## Lộ trình áp dụng

- **Tuần 1:** Dựng phần nền (`verify`, `CLAUDE.md`), áp dụng bước implement, verify và compound cho task cỡ S để quen nhịp *"test xanh mới xong"* và *"ghi bài học cuối task"*.
- **Tuần 2:** Bổ sung `/grill` và `/plan` cho task cỡ M.
- **Tuần 3:** Bật subagent `reviewer`; nếu báo nhiều lỗi vặt thì siết prompt chỉ báo lỗi mức trung bình trở lên.
- **Về sau:** Cân nhắc thêm state file và vòng lặp tự động (Ralph) cho task cỡ L có bộ test đủ chặt.

## Lưu ý khi áp dụng

- **Repo có sẵn (brownfield):** Nếu test còn thưa, cho agent viết characterization test cho module sắp sửa trước rồi mới làm tính năng mới.
- **Chia theo repo:** Mỗi repo có `CLAUDE.md` và lệnh `verify` riêng. Với tính năng đụng cả frontend lẫn backend, chốt hợp đồng API trong spec trước.
- **Không đẻ spec cho mọi thứ:** Task cỡ S (< 15 phút, sửa UI, hotfix đơn giản) bỏ qua spec — chỉ cần `verify` và `compound` (nếu có lỗi hệ thống).
- **Chống phình rules:** Prune `CLAUDE.md` mỗi 2–4 tuần để luôn ngắn gọn (< 150 dòng).
- **Workflow nhanh thay thế:** Thư mục `.ai/` vẫn được giữ sẵn nếu bạn muốn dùng flow plan tạm gọn nhẹ không cần slash commands.
