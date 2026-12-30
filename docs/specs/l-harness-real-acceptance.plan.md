# Plan: l-harness-real-acceptance (Pha A)

> Human approval required before Step 3.

## Tasks

### 1. Mở rộng schema `features.json` & `verify-contract.mjs` (15–20 min)

- Files:
  - `templates/features-template.json`
  - `skills/engineering/harness/scripts/verify-contract.mjs`
  - `skills/engineering/harness/scripts/test-verify-contract.mjs`
- Chi tiết:
  - Cập nhật `templates/features-template.json` bổ sung ví dụ các trường mới (`kind`, `requires`, `contract_steps`, `acceptance_steps`, `profile`, `needs_human`).
  - Trong `verify-contract.mjs`: tương thích ngược (mặc định `kind: "unit"`, `needs_human: false`); validate `kind` (`unit|integration|ui`), `requires` (`os`, `binaries`), `contract_steps`, `acceptance_steps`, `profile`, `needs_human`; báo lỗi nếu `kind` là `integration`/`ui` mà thiếu `acceptance_steps` (rỗng/không có), hoặc có bước `MANUAL:` mà `needs_human !== true`.
- Test that proves done: `node skills/engineering/harness/scripts/test-verify-contract.mjs`

### 2. Nâng cấp `evaluate-feature.mjs` & `prompts/evaluator.md` chấm 3 tầng + `requires` + `MANUAL:` + `evidence`/`negative_check` (25–30 min)

- Files:
  - `skills/engineering/harness/scripts/evaluate-feature.mjs`
  - `skills/engineering/harness/scripts/test-evaluate-feature.mjs`
  - `skills/engineering/harness/prompts/evaluator.md`
- Chi tiết:
  - Check `requires` (`os`, `binaries` dạng `<bin>` và `<bin>>=<x.y.z>` qua `<bin> --version`) trước khi chạy; thiếu thì trả `FAIL: environment missing <chi tiết>` và ghi log.
  - Chạy theo thứ tự `unit` (`steps`) → `contract` (`contract_steps`) → `acceptance` (`acceptance_steps`), dừng ở tầng đầu tiên đỏ, ghi `{"tier":"unit|contract|acceptance","ok":true|false}` vào `harness-log.jsonl`.
  - Gặp bước `MANUAL:`: không chạy lệnh, trả `{"verdict":"FAIL","reason":"needs_human: <mô tả bước>"}`, không bật `passes`.
  - Với feature `kind: "integration"`/`"ui"` hoặc có `profile`/`acceptance_steps`: bác `PASS` nếu thiếu `evidence` (mảng không rỗng) hoặc thiếu `negative_check`; miễn cả hai cho `kind: "unit"` mặc định. Hỗ trợ lưu bằng chứng nặng ở `os.tmpdir()/ai-workflow-evidence/<task>/<feature-id>/`.
  - Cập nhật `prompts/evaluator.md` mô tả quy trình 3 tầng và định dạng verdict mới.
- Test that proves done: `node skills/engineering/harness/scripts/test-evaluate-feature.mjs`

### 3. Nâng cấp `ralph-loop.mjs` xử lý `awaiting_human` & summary cuối (20–25 min)

- Files:
  - `skills/engineering/harness/scripts/ralph-loop.mjs`
  - `skills/engineering/harness/scripts/test-ralph-loop.mjs`
- Chi tiết:
  - Khi feature `needs_human: true` đã xanh tầng `unit` + `contract` (evaluator dừng ở `needs_human:` / `MANUAL:`): đánh dấu `awaiting_human` trong `docs/specs/<task>.state.md` và bỏ qua sang feature kế tiếp thay vì đốt vòng lặp.
  - Summary cuối in riêng mục `awaiting_human` để người dùng tự chạy nghiệm thu tay.
- Test that proves done: `node skills/engineering/harness/scripts/test-ralph-loop.mjs`

### 4. Cụm fix vận hành `/l-harness` (`run-l-harness.sh` & `write-agy-settings.mjs`) (20–30 min)

- Files:
  - `skills/engineering/harness/scripts/write-agy-settings.mjs`
  - `skills/engineering/l-harness/scripts/run-l-harness.sh`
  - `skills/engineering/l-harness/scripts/test-run-l-harness.sh`
- Chi tiết:
  - Kiểm tra/bảo đảm `write-agy-settings.mjs` có `command(bash scripts/check-test-integrity.sh)` và `command(npx)` trong allowlist evaluator (kèm test xác nhận).
  - Trong `run-l-harness.sh`: bỏ `--mode plan` khỏi lệnh evaluator `agy`; cập nhật `--doctor` (timeout mặc định 60s qua `HARNESS_DOCTOR_TIMEOUT_SEC`, có response hợp lệ dù exit `print_timeout` → `WARN`, kiểm tra output thật của `git --version`); hỗ trợ `--resume-from <branch>` (kể cả khi tự retry); in gợi ý `MAX_LOOPS ≈ 2 × số feature`.
- Test that proves done: `bash skills/engineering/l-harness/scripts/test-run-l-harness.sh`

### 5. Kiểm tra toàn bộ & Obligations (10 min)

- Files:
  - `docs/obligations.md` (cập nhật ở commit cuối Step 7)
- Test that proves done: `make verify` (gồm `check-skills.py`, `test-harness`, `test-run-l-harness.sh`, `test-install-harness.sh`, `check-test-integrity.sh`)

## Done when

- [ ] Every plan task has a proving test
- [ ] Human approved this plan
