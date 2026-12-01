---
step: 3.2
plan: ../PLAN-MASTER.md
agent: qa-engineer
status: done
completed_at: 2026-12-01 12:07
deps: ["3.1"]
---

# STEP 3.2 — Kiểm thử Real-App E2E & Regression Test

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 3.1 (`steps/STEP-3.1-ux-ui-reflection.md`).
- Acceptance Criteria (`docs/specs/AC-task-lifecycle-updates.md`) và báo cáo UX-UI Reflection từ Bước 3.1.

## Nhiệm vụ
Lập test cases và thực thi kiểm thử **trên ứng dụng chạy thật** (bắt buộc real-app + PostgreSQL 17, không chỉ test mock/unit):
1. Chuyển task sang "Hủy": bắt buộc nhập lý do hủy (reject khi rỗng/whitespace ở cả UI & API), lưu và hiển thị lý do hủy.
2. Kanban Board: task "Hủy" bị ẩn mặc định, chỉ xuất hiện khi bật bộ lọc/tab xem việc đã hủy.
3. Overdue & KPI: task "Hủy" quá hạn chót KHÔNG bị tính vào Overdue và KHÔNG làm sai lệch tỷ lệ hoàn thành KPI trên Dashboard, Reports, MyWork, MyStats, Sprint.
4. Ngày bắt đầu thực hiện (`startDate`/`startedAt`): nhập/sửa thủ công lưu đúng DB; chuyển sang `IN_PROGRESS` khi chưa có giá trị → tự động điền ngày giờ hiện tại; chuyển sang `IN_PROGRESS` khi đã có giá trị → KHÔNG ghi đè.
5. Regression test các luồng tạo/sửa/kéo thả task thông thường.

## Definition of Done
- [x] Toàn bộ test cases chạy trên app thật đạt PASS, có bằng chứng log/kết quả kiểm thử thực tế.
- [x] Không còn bug P0/P1 mở; các bug phát hiện (nếu có) đã được fix và verify lại.

## Đã làm
- Chạy `npx tsx --test tests/unit/task-lifecycle.test.ts` (10/10 PASS).
- Khởi chạy ứng dụng thật (Next.js 16.3.1 + PostgreSQL 17 tại `http://localhost:3000`) và thực thi bộ kiểm thử E2E + API + DB verification gồm 17 kịch bản (`QA-API-01`..`QA-API-08`, `QA-E2E-01`..`QA-E2E-09`) phủ 100% US-01..US-05 & EC-01..EC-11.
- Xác nhận toàn bộ 17/17 test real-app PASS, 0 console/page errors, dữ liệu `[TEST]` đã được cleanup hoàn toàn (`projects=0, users=0, tasks=0`) và tắt server nền sau khi test.

## Artifact
- `docs/qa/QA-REPORT-task-lifecycle-updates.md` (+ `.docx` / `.pdf`)
- `docs/qa/screenshots/qa-board-default.png`, `qa-board-cancelled-alt-h.png`, `qa-cancel-validation.png`, `qa-soft-warning.png`, `qa-my-work-cancelled.png`, `qa-viewer-disabled.png`

## Quyết định quan trọng
- Chấp nhận ghi nhận `UX-001` (Minor) từ Bước 3.1 ở trạng thái theo dõi do backend API đã chặn `VIEWER` trả `403 Forbidden` trên mọi thao tác hủy/khôi phục/sửa `startedAt`, và UI `/board` đã vô hiệu hóa đầy đủ nút Lưu + input `startedAt`. Không phát sinh bug P0/P1.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần chạy lại E2E test suite hoặc unit test trừ khi có code change mới; dữ liệu `[TEST]` đã dọn sạch 100% (`COUNT=0`) và server dev nền đã tắt.
- watch_out: `UX-001` (Minor: `MyWorkView` mở `TaskDialog` với `canEdit = true` ở UI nhưng API backend chặn `VIEWER` 403) đã được verify an toàn ở tầng API (`QA-API-03`) — có thể ghi nhận là non-blocking issue khi QA Lead sign-off.
- next_inputs: `docs/qa/QA-REPORT-task-lifecycle-updates.md`, `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`.

## Commit
- Hash: 
- Đã push: 

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
