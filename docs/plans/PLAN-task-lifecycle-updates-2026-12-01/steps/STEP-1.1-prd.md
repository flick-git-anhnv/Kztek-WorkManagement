---
step: 1.1
plan: ../PLAN-MASTER.md
agent: product-manager
status: done
completed_at: 2026-12-01 10:42
deps: []
---

# STEP 1.1 — Viết PRD vòng đời công việc (Trạng thái Hủy & Ngày bắt đầu thực hiện)

## Input nhận
- Đọc `../PLAN-MASTER.md` và `_workspace/CONTEXT-HINTS.md`.
- Phạm vi yêu cầu đã chốt từ user:
  1. Bổ sung trạng thái "Hủy" (`CANCELLED`) cho công việc: ẩn mặc định trên Kanban Board (chỉ xem qua bộ lọc hoặc tab/danh sách), loại trừ khỏi Overdue & KPI, bắt buộc nhập lý do hủy khi chuyển sang trạng thái "Hủy".
  2. Bổ sung Ngày bắt đầu thực hiện (`startDate` / `startedAt`): cho phép nhập/chỉnh sửa thủ công trong Task Detail (và API), tự động điền ngày giờ hiện tại khi chuyển sang "Đang thực hiện" (`IN_PROGRESS`) nếu chưa có giá trị (KHÔNG ghi đè giá trị đã nhập).

## Nhiệm vụ
Thu thập và chuẩn hóa yêu cầu sản phẩm thành tài liệu PRD (`docs/prd/PRD-task-lifecycle-updates.md`) bao gồm mục tiêu nghiệp vụ, phạm vi tác động (Task Detail, Kanban Board, MyWork, Reports, Dashboard, Sprints, API/DB), quy tắc nghiệp vụ chi tiết và tiêu chí thành công.

## Definition of Done
- [x] Tạo `docs/prd/PRD-task-lifecycle-updates.md` đầy đủ mục tiêu, đối tượng sử dụng, phạm vi màn hình/API và quy tắc nghiệp vụ cho cả `CANCELLED` và `startDate`/`startedAt`.
- [x] Làm rõ quy tắc edge cases (khôi phục task từ `CANCELLED`, sửa/xóa `startDate`/`startedAt`, tương thích dữ liệu task cũ).
- [x] Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` cho tài liệu `.md` tạo mới (theo R1).

## Đã làm
- Đọc và đối chiếu cấu trúc dữ liệu hiện tại trong `prisma/schema.prisma` (`Task` model, `Task.status` hiện hỗ trợ `BACKLOG | TODO | IN_PROGRESS | IN_REVIEW | DONE`, có `dueDate`, `completedAt`, `createdAt`, `updatedAt`, chưa có trường `startDate`/`startedAt`, `cancelReason`, `cancelledAt`), `src/lib/constants.ts`, `src/lib/types.ts`, và các API/UI liên quan (`/api/tasks/[taskId]`, `/api/projects/[projectId]/tasks`, `/api/my-work`, `/api/me/stats`, `/api/projects/[projectId]/dashboard`, `/api/projects/[projectId]/reports`, `src/app/board/page.tsx`, `src/components/board/task-dialog.tsx`, `src/app/my-work/my-work-view.tsx`).
- Tạo `docs/prd/PRD-task-lifecycle-updates.md` chuẩn hóa đầy đủ mục tiêu (G1–G5), Non-goals, đối tượng sử dụng, phạm vi tác động toàn hệ thống, quy tắc nghiệp vụ chi tiết cho `CANCELLED` (ẩn mặc định Kanban Board, lọc/danh sách xem lại, bắt buộc `cancelReason`, `cancelledAt`, loại trừ hoàn toàn khỏi Overdue & mẫu số KPI) và `startDate`/`startedAt` (nhập/sửa/xóa thủ công, tự động điền khi chuyển sang `IN_PROGRESS` chỉ khi đang `null`, tuyệt đối không ghi đè).
- Bổ sung bảng Edge Cases chi tiết (EC1–EC9): khôi phục task từ `CANCELLED`, chuyển `DONE ↔ CANCELLED`, xóa trống `startDate` khi đang ở `IN_PROGRESS`, chuyển qua lại `TODO ↔ IN_PROGRESS`, tương thích dữ liệu cũ `NULL`, phân quyền `VIEWER` (`403`), đồng bộ SWR cache & SSE.
- Chạy `md_to_docx_kztek.py` (Rule R1) tạo `PRD-task-lifecycle-updates.docx` & `PRD-task-lifecycle-updates.pdf`, và cập nhật DOCX/PDF cho `STEP-1.1-prd.md` & `PLAN-MASTER.md`.

## Artifact
- `docs/prd/PRD-task-lifecycle-updates.md`
- `docs/prd/PRD-task-lifecycle-updates.docx`
- `docs/prd/PRD-task-lifecycle-updates.pdf`
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.1-prd.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Bảo toàn lịch sử khi khôi phục task từ `CANCELLED`:** Khi khôi phục task `CANCELLED` về trạng thái làm việc khác, xóa `cancelledAt = null` và `cancelReason = null` trên bản ghi hiện tại nhưng giữ nguyên vết lý do hủy cũ trong bảng `Activity` (do lúc hủy đã ghi nhận vào `Activity`).
- **Tách biệt `DONE` và `CANCELLED` về mặt KPI & thời điểm:** Chuyển sang `CANCELLED` phải đặt `completedAt = null` và `cancelledAt = now()`; mẫu số tính tỷ lệ hoàn thành KPI (`completionRate`, `pointsCompletionRate`) và `overdue` loại trừ hoàn toàn task `CANCELLED`.
- **Auto-fill `startDate`/`startedAt` chỉ kích hoạt khi chuyển trạng thái sang `IN_PROGRESS`:** Không tự động điền lại nếu người dùng chủ động xóa trống giá trị khi task đang ở sẵn trạng thái `IN_PROGRESS`, và không backfill cho các task cũ trong PostgreSQL.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần khảo sát lại `prisma/schema.prisma` phần `Task` hiện hữu (`BACKLOG | TODO | IN_PROGRESS | IN_REVIEW | DONE`; đã có `dueDate`, `completedAt`; chưa có `startDate`/`startedAt`, `cancelReason`, `cancelledAt`) hay xác định lại phạm vi PRD cấp cao.
- watch_out: (1) Kanban Board hiện chạy ở `/board` (`src/app/board/page.tsx`) còn `/projects/[projectId]/board/page.tsx` là route redirect sang `/board`; (2) Có 2 endpoint cập nhật task song song là `src/app/api/tasks/[taskId]/route.ts` và `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`; (3) Cần chốt rõ trong Bước 1.2 & 1.3 format nhập liệu `Date` hay `DateTime` cho `startDate`/`startedAt` trên UI và ngưỡng độ dài `cancelReason`, còn Bước 1.6 chốt tên cột chính thức trên Prisma (`startedAt` vs `startDate`).
- next_inputs: `docs/prd/PRD-task-lifecycle-updates.md` (đặc biệt mục 3, 4, 5 Edge Cases EC1–EC9 và mục 9 Câu hỏi mở R1–R4).

## Commit
- Hash: `3d589c5` (PRD) + commit cập nhật plan/step
- Đã push: Có (`origin/feature/phase-g0-security-and-golive-blockers`)

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
