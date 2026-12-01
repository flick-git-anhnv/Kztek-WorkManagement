---
step: 1.2
plan: ../PLAN-MASTER.md
agent: business-analyst
status: done
completed_at: 2026-12-01 10:49
deps: ["1.1"]
---

# STEP 1.2 — Chi tiết hóa User Story & Acceptance Criteria

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 1.1 (`steps/STEP-1.1-prd.md`).
- Tài liệu PRD từ Bước 1.1: `docs/prd/PRD-task-lifecycle-updates.md`.

## Nhiệm vụ
Chuyển hóa PRD thành bộ User Stories và Acceptance Criteria chi tiết (Given/When/Then) tại `docs/specs/AC-task-lifecycle-updates.md` cho toàn bộ các luồng: chuyển sang "Hủy" + bắt buộc lý do hủy, ẩn mặc định & lọc trên Kanban Board, loại trừ khỏi Overdue & KPI ở mọi báo cáo/thống kê, và nhập tay/auto-fill `startDate`/`startedAt` không ghi đè.

## Definition of Done
- [x] Tạo `docs/specs/AC-task-lifecycle-updates.md` bao phủ 100% user stories, happy path và negative/edge cases (lý do hủy rỗng/chỉ có khoảng trắng, chuyển ngược từ `CANCELLED`, đổi trạng thái sang `IN_PROGRESS` khi đã có vs chưa có `startDate`/`startedAt`).
- [x] Quy định rõ ma trận công thức tính Overdue và tỷ lệ hoàn thành KPI trên Dashboard, Reports, MyWork, MyStats, Sprint.
- [x] Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` cho tài liệu `.md` tạo mới (theo R1).

## Đã làm
- Đọc `docs/prd/PRD-task-lifecycle-updates.md` và đối chiếu trực tiếp logic tính toán hiện tại trên các file nguồn (`src/lib/constants.ts`, `src/lib/types.ts`, `src/components/board/task-dialog.tsx`, `src/components/board/new-task-dialog.tsx`, `src/app/board/board-view.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/api/my-work/route.ts`, `src/app/api/me/stats/route.ts`, `src/app/api/projects/[projectId]/dashboard/route.ts`, `src/app/api/projects/[projectId]/reports/route.ts`, `src/app/projects/[projectId]/sprints/page.tsx`).
- Tạo `docs/specs/AC-task-lifecycle-updates.md` bao gồm:
  - Chốt 5 điểm mở từ PRD (BD-01..BD-05): nhãn thống nhất `Đã hủy` (`#64748b`), ngưỡng `cancelReason` (3–1000 ký tự sau `.trim()`), control `<Input type="datetime-local" />` cho `startDate`/`startedAt`, quy tắc quick-toggle/drag-drop, và giảm điểm hiệu lực Sprint Burndown/Velocity khi task chuyển sang `CANCELLED`.
  - 2 sơ đồ luồng nghiệp vụ dạng ảnh PNG chuẩn R15 (`images/AC-task-lifecycle-updates_mmd01_d798f052.png` và `images/AC-task-lifecycle-updates_mmd02_32175592.png`).
  - 5 User Stories chi tiết (`US-01`..`US-05`) kèm Acceptance Criteria `Given / When / Then` cho happy path, negative cases và edge cases (`EC-01`..`EC-11`).
  - Ma trận công thức Overdue, Urgent & KPI đối chiếu từng endpoint/màn hình (Dashboard, Reports, MyWork, MyStats, Sprints, Board `timeFilter=OVERDUE`, `TaskDialog.isOverdue`).
- Chạy `render-diagram.py` và `md_to_docx_kztek.py` xuất `AC-task-lifecycle-updates.docx` & `.pdf` sạch 0 cảnh báo.

## Artifact
- `docs/specs/AC-task-lifecycle-updates.md`
- `docs/specs/AC-task-lifecycle-updates.docx`
- `docs/specs/AC-task-lifecycle-updates.pdf`
- `docs/specs/images/AC-task-lifecycle-updates_mmd01_d798f052.png`
- `docs/specs/images/AC-task-lifecycle-updates_mmd02_32175592.png`
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.2-user-stories-ac.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **BD-01 (Nhãn & màu `CANCELLED`):** Thống nhất dùng nhãn tiếng Việt **`Đã hủy`** và màu **`#64748b`** (đồng bộ với `PROJECT_STATUSES.CANCELLED` trong `src/lib/constants.ts`).
- **BD-02 (Ngưỡng `cancelReason`):** Bắt buộc không rỗng sau `.trim()`, tối thiểu **3 ký tự**, tối đa **1000 ký tự**; thiếu/sai trả `400 Bad Request`. Nếu giữ nguyên `CANCELLED` và sửa trường khác mà không truyền `cancelReason` thì giữ nguyên lý do cũ (EC-02).
- **BD-03 (Định dạng UI `startDate`/`startedAt`):** Trong khi `dueDate` dùng `<Input type="date" />`, trường Ngày bắt đầu thực hiện dùng **`<Input type="datetime-local" />`** (kèm nút xóa nhanh về `null`) để bảo toàn và cho phép chỉnh giờ từ cơ chế `auto-fill` `now()`; DB/API lưu `DateTime` ISO UTC và chấp nhận cả ISO datetime lẫn `YYYY-MM-DD`.
- **BD-04 & BD-05 (MyWork quick-toggle & Sprint Burndown):** Ẩn/vô hiệu quick-toggle trên task `CANCELLED` ở `/my-work`; kéo thả Kanban sang `IN_PROGRESS` đồng bộ lại task từ response server; Sprint Burndown/Velocity/Progress giảm tổng điểm hiệu lực khi task trong sprint bị hủy (`status !== "CANCELLED"`).

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần phân tích lại 6 cụm công thức Overdue/KPI trên các API (`/api/projects/[projectId]/dashboard`, `/api/projects/[projectId]/reports`, `/api/my-work`, `/api/me/stats`, `sprints/page.tsx`, `board-view.tsx`) hay chốt lại nhãn `Đã hủy`, ngưỡng `cancelReason` (3–1000 ký tự), format UI `datetime-local` cho `startDate`/`startedAt`.
- watch_out: (1) `task-dialog.tsx` hiện dùng cơ chế explicit Save (`handleSave` / Ctrl+S) với `<Input type="date" />` cho `dueDate` ở `YYYY-MM-DD`, nên khi đặt `<Input type="datetime-local" />` cho `startDate`/`startedAt` cần thiết kế layout cân đối và hiển thị cảnh báo nhẹ nếu `startDate > dueDate`; (2) `board-view.tsx` dòng `timeFilter === "OVERDUE"` và `task-dialog.tsx` dòng `isOverdue` hiện mới loại trừ `status !== "DONE"`, cần bổ sung loại trừ `CANCELLED`; (3) `my-work/route.ts` hiện dùng nhánh `else` cho mọi status khác `DONE`, nếu không tách nhánh `CANCELLED` sẽ bị đếm nhầm vào `todoCount` và `overdueCount`.
- next_inputs: `docs/specs/AC-task-lifecycle-updates.md` (đặc biệt Mục 2 BD-01..05, Mục 4 US-01..US-05, Mục 5 Ma trận công thức KPI/Overdue và Mục 7 Checklist đầu vào cho Bước 1.3 & 1.6).

## Commit
- Hash: cập nhật ở commit hoàn tất Bước 1.2
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
