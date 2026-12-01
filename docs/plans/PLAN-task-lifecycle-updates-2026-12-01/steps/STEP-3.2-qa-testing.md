---
step: 3.2
plan: ../PLAN-MASTER.md
agent: qa-engineer
status: done
completed_at: 2026-12-01 12:04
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
- Chạy `npx tsx --test tests/unit/task-lifecycle.test.ts` → **10/10 PASS** (3 suites).
- Khởi chạy ứng dụng thật Next.js 16.3.1 + PostgreSQL 17 (`http://localhost:3000`) và thực thi bộ kiểm thử E2E + API + DB verification (`TC-01`..`TC-08`) bằng Edge Headless (Playwright 1.65.1) phủ 100% US-01..US-05 & EC-01..EC-11:
  - `TC-01`: Validation `cancelReason` (thiếu / khoảng trắng / `< 3` / `> 1000` ký tự) trên `PATCH /api/tasks/[id]`, `PATCH /api/projects/[pid]/tasks/[id]`, `POST /api/projects/[pid]/tasks` → `400 Bad Request`, DB không đổi.
  - `TC-02`: UI `TaskDialog` chặn `"ab"`, lưu thành công lý do hợp lệ, ẩn nhãn `"Quá hạn"`, hiển thị banner hủy, lưu DB + ghi `Activity`.
  - `TC-03`: Kanban Board `/board` ẩn `CANCELLED` mặc định, `Alt+H` bật bảng công việc đã hủy, lọc `Quá hạn` loại trừ `CANCELLED`.
  - `TC-04`: `DONE → CANCELLED` xóa `completedAt`; EC-02 giữ nguyên `cancelReason` khi sửa trường khác & chặn `""`; khôi phục `→ DONE` xóa trường hủy & đặt `completedAt`.
  - `TC-05`: Loại trừ `CANCELLED` khỏi Overdue/KPI trên `/dashboard`, `/reports`, `/my-work`, `/api/me/stats`, `/sprints` & kiểm tra chia cho 0 (`QAZERO` → `totalTasks=0, completionRate=0`).
  - `TC-06`: `startedAt` auto-fill khi sang `IN_PROGRESS`, EC-05 không ghi đè, EC-04 xóa về `null` khi đang ở `IN_PROGRESS` giữ `null`, EC-06 soft warning khi `startedAt > dueDate` vẫn cho lưu, `POST` & `400 invalid-date`.
  - `TC-07`: Tài khoản `VIEWER` bị chặn `403` trên API khi hủy/khôi phục/sửa `startedAt` và bị vô hiệu hóa control chỉnh sửa trên `/board`.
  - `TC-08`: Regression CRUD bình thường + `0` console/page errors.
- Dọn sạch toàn bộ dữ liệu test (`COUNT = 0`) và tắt server nền sau khi test xong.

## Artifact
- `docs/qa/QA-REPORT-task-lifecycle-updates.md` (kèm `.docx` / `.pdf` theo Rule R1)

## Quyết định quan trọng
- Xác nhận đạt chuẩn chất lượng release (0 P0/P1). Ghi nhận `UX-001` từ Bước 3.1 (Minor UI trên `MyWorkView`) là non-blocking vì backend API đã chặn `VIEWER` trả `403`.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần chạy lại E2E/API/Unit tests cho `CANCELLED` và `startedAt`; 8/8 E2E suites + 10/10 Unit tests đã PASS trên app thật và dữ liệu test đã được dọn sạch (`COUNT=0`).
- watch_out: UX-001 (`MyWorkView` truyền `canEdit = true` ở UI cho `VIEWER`, backend đã chặn `403`) được ghi nhận theo dõi cho sprint cải tiến sau, không chặn sign-off P0/P1.
- next_inputs: `docs/qa/QA-REPORT-task-lifecycle-updates.md`, `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`.

## Commit
- Hash: 
- Đã push: 

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
