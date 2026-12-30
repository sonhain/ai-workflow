# Spec: l-harness-real-acceptance (Pha A)

## Goal

- Siết chặt vòng lặp `/harness` và `/l-harness` để "test xanh" phản ánh đúng nghiệm thu trên hệ thống thật, không "xanh giả" từ test dùng fake:
  1. Mở rộng schema `features.json` (tương thích ngược) với `kind`, `requires`, `contract_steps`, `acceptance_steps`, `profile`, `needs_human` và kiểm tra bằng `verify-contract.mjs`.
  2. Nâng cấp `evaluate-feature.mjs` + `prompts/evaluator.md` chấm 3 tầng (`steps` → `contract_steps` → `acceptance_steps`), kiểm tra `requires` trước khi chạy, không tự bật `passes` cho bước `MANUAL:`, bắt buộc `evidence` + `negative_check` với feature `integration`/`ui` (hoặc có `profile`/`acceptance_steps`), và ghi kết quả theo tầng vào `harness-log.jsonl`.
  3. Nâng cấp `ralph-loop.mjs` xử lý `needs_human: true`: khi `unit` + `contract` đã xanh thì đánh dấu `awaiting_human` và chuyển sang feature kế thay vì đốt vòng; in riêng danh sách `awaiting_human` ở summary cuối.
  4. Gom cụm fix vận hành `/l-harness`: bỏ `--mode plan` ở evaluator `agy` (`run-l-harness.sh`), bổ sung `command(bash scripts/check-test-integrity.sh)` và `command(npx)` vào allowlist evaluator (`write-agy-settings.mjs`), nâng `--doctor` (timeout 60s qua `HARNESS_DOCTOR_TIMEOUT_SEC`, `print_timeout` nhưng có response hợp lệ → `WARN`, kiểm tra output thật của `git --version`), hỗ trợ `--resume-from <branch>`, và gợi ý `MAX_LOOPS ≈ 2 × số feature`.

## Out of scope

- **Pha B (tách sang task `/m` kế tiếp):**
  - Evaluator khác model/CLI (mục 4b: `HARNESS_GEN_AGENT/MODEL`, `HARNESS_EVAL_AGENT/MODEL`, `resolve-agent.sh` hai vai).
  - 4 file profile đầu tiên (`skills/engineering/harness/prompts/profiles/{cli,web-ui,vscode-extension,desktop-gui}.md`) và cập nhật skill `plan` / `human-approval` (Gate 2).
- Mọi thay đổi trong repo `hermes-build` (chẩn đoán code 64, contract `cua-driver`, capability manifest, chính sách app nhạy cảm).

## Acceptance criteria

- [ ] `templates/features-template.json` có ví dụ cho các trường mới (`kind`, `requires`, `contract_steps`, `acceptance_steps`, `profile`, `needs_human`) mà vẫn hợp lệ với `verify-contract.mjs`.
- [ ] `verify-contract.mjs` tương thích ngược: feature cũ không có `kind`/`needs_human` mặc định `kind: "unit"`, `needs_human: false` và pass validation.
- [ ] `verify-contract.mjs` báo lỗi nếu `kind` là `"integration"` hoặc `"ui"` mà thiếu `acceptance_steps` (rỗng hoặc không khai báo), hoặc nếu có bước bắt đầu bằng `"MANUAL:"` mà `needs_human` không phải `true`.
- [ ] `evaluate-feature.mjs` kiểm tra `requires` (`os` và `binaries` dạng `<bin>` hoặc `<bin>>=<x.y.z>` qua `<bin> --version`) trước khi chạy; thiếu OS hoặc thiếu binary/version thấp hơn thì trả `FAIL` với lý do bắt đầu bằng `environment missing`.
- [ ] `evaluate-feature.mjs` chạy theo thứ tự 3 tầng `unit` (`steps`) → `contract` (`contract_steps`) → `acceptance` (`acceptance_steps`), dừng ngay ở tầng đầu tiên đỏ và ghi bản ghi `{"tier":"unit|contract|acceptance","ok":true|false}` vào `harness-log.jsonl`.
- [ ] Gặp bước bắt đầu bằng `MANUAL:` ở `evaluate-feature.mjs`: không chạy lệnh, trả `{"verdict":"FAIL","reason":"needs_human: <mô tả bước>"}` và không bật `passes: true`.
- [ ] Với feature `kind: "integration"` / `"ui"` hoặc có khai báo `profile`/`acceptance_steps`, `evaluate-feature.mjs` bác verdict `PASS` nếu thiếu `evidence` (mảng không rỗng) hoặc thiếu `negative_check`; với feature `kind: "unit"` mặc định thì miễn cả hai để giữ tương thích ngược. Bằng chứng nặng (nếu có) lưu ở `os.tmpdir()/ai-workflow-evidence/<task>/<feature-id>/`.
- [ ] `ralph-loop.mjs`: khi feature `needs_human: true` đã xanh tầng `unit` + `contract` (chỉ dừng ở `MANUAL:`), đánh dấu trạng thái `awaiting_human` trong state và chuyển sang feature kế tiếp thay vì đốt hết `MAX_LOOPS`; summary cuối in riêng mục `awaiting_human`.
- [ ] `write-agy-settings.mjs` thêm `command(bash scripts/check-test-integrity.sh)` và `command(npx)` vào allowlist evaluator; `run-l-harness.sh` bỏ `--mode plan` khỏi lệnh evaluator `agy`.
- [ ] `run-l-harness.sh --doctor` dùng timeout mặc định 60s (`HARNESS_DOCTOR_TIMEOUT_SEC`), trả `WARN` (không `FAIL`) nếu nhận response hợp lệ dù exit `print_timeout`, và kiểm tra output thật của `git --version`.
- [ ] `run-l-harness.sh` hỗ trợ `--resume-from <branch>` để tiếp tục trên nhánh worktree trước đó (kể cả khi tự retry) và gợi ý `MAX_LOOPS ≈ 2 × số feature` khi cấu hình.
- [ ] Toàn bộ bộ test hiện có và test mới đều xanh qua `make verify`.

## Risks

- **Vỡ tương thích ngược với test fixture cũ** (`todo.features.json`, `fake-evaluator.mjs`): giảm thiểu bằng mặc định `kind: "unit"`, `needs_human: false` và miễn `evidence`/`negative_check` cho `kind: "unit"` mặc định.
- **Khác biệt OS (Windows vs Linux/macOS) khi check `requires.binaries`**: giảm thiểu bằng test unit với stub/mock binary hoặc `node --version` (luôn có sẵn trên mọi máy chạy test).
- **Lệnh allowlist của evaluator thay đổi format**: giữ đúng cú pháp `command(...)` hiện có trong `write-agy-settings.mjs` và cập nhật test tương ứng.

## Related files / modules

- `templates/features-template.json` — mẫu `features.json` mở rộng.
- `skills/engineering/harness/scripts/verify-contract.mjs` & `test-verify-contract.mjs` — validate schema mới + tương thích ngược.
- `skills/engineering/harness/scripts/evaluate-feature.mjs` & `test-evaluate-feature.mjs` — chấm 3 tầng, check `requires`, `MANUAL:`, `evidence`/`negative_check`, log theo tầng.
- `skills/engineering/harness/prompts/evaluator.md` — cập nhật hướng dẫn chấm 3 tầng và định dạng verdict mới.
- `skills/engineering/harness/scripts/ralph-loop.mjs` & `test-ralph-loop.mjs` — xử lý `awaiting_human` và summary cuối.
- `skills/engineering/harness/scripts/write-agy-settings.mjs` — cập nhật allowlist evaluator.
- `skills/engineering/l-harness/scripts/run-l-harness.sh` & `test-run-l-harness.sh` — bỏ `--mode plan`, nâng `--doctor`, thêm `--resume-from`, gợi ý `MAX_LOOPS`.

## Obligations (size M/L)

- Adds: `O-16` — `features.json` supports 3-tier verification (`unit`/`contract`/`acceptance`), `requires`, `needs_human`/`awaiting_human`, and mandatory `evidence`+`negative_check` for `integration`/`ui` features (`make test-harness`).
- Revises: `O-14` (bổ sung `--resume-from`, `--doctor` timeout/warn, bỏ `--mode plan` ở evaluator `agy`), `O-15` (mở rộng harness evaluator 3 tầng + `awaiting_human`).
- Retires: none.
