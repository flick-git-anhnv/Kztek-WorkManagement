---
step: 1.6
plan: ../PLAN-MASTER.md
agent: tech-lead
status: done
completed_at: 2026-12-01 11:12
deps: ["1.5"]
---

# STEP 1.6 — Viết Technical Design Doc & Chia task chi tiết

## Input nhận
- Đọc `../PLAN-MASTER.md`, `code-graph/CODE-GRAPH.md`, `_workspace/CONTEXT-HINTS.md` và Handoff Payload của Bước 1.5 (`steps/STEP-1.5-sprint-plan.md`).
- PRD, AC và UI/UX Design Doc từ các bước Phase 1.

## Nhiệm vụ
Khảo sát codebase thực tế (Prisma schema, API routes `/tasks`, `/my-work`, `/me/stats`, `/reports`, `/dashboard`, `/sprints`, `TaskDialog`, `board/page.tsx`, `tab-cache.ts`, `notifications.ts`) và viết Technical Design Doc (`docs/tech/TDD-task-lifecycle-updates.md`) quy định rõ: thiết kế DB schema & migration an toàn, API contract & validation (`cancelReason` bắt buộc khi `CANCELLED`, auto-fill `startDate`/`startedAt` khi sang `IN_PROGRESS` chỉ khi null/chưa có), công thức truy vấn loại trừ `CANCELLED` khỏi Overdue & KPI, và checklist chi tiết cho Senior Developer.

## Definition of Done
- [x] Tạo `docs/tech/TDD-task-lifecycle-updates.md` chỉ rõ từng file cần sửa, schema DB (`prisma/schema.prisma`), migration strategy không mất dữ liệu, API validation & edge-case handling.
- [x] Liệt kê đầy đủ mọi nơi tính Overdue, KPI, đếm tổng việc và lọc Kanban trên cả backend lẫn frontend để không bỏ sót điểm tính toán nào.
- [x] Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` cho tài liệu `.md` tạo mới (theo R1).

## Đã làm
- Đọc `code-graph/CODE-GRAPH.md` (Rule R2) và khảo sát trực tiếp toàn bộ codebase thực tế (`prisma/schema.prisma`, `src/lib/constants.ts`, `src/lib/types.ts`, `src/lib/task-activity.ts`, `src/lib/tab-cache.ts`, `src/lib/notifications.ts`, `src/lib/notification-queue.ts`, `src/lib/mail.ts`, `src/app/globals.css`, các API routes `/tasks`, `/my-work`, `/me/stats`, `/dashboard`, `/reports`, `/sprints`, `/admin/projects`, `/tickets/.../convert`, `/notion/import`, cùng các màn hình `TaskDialog`, `NewTaskDialog`, `TaskCard`, `BoardView`, `MyWorkView`, `ReportsPage`, `DashboardPage`, `SprintsPage`, `SprintDetailDialog`, `MyStatsPage`).
- Tạo `docs/tech/TDD-task-lifecycle-updates.md` (kèm 2 sơ đồ kiến trúc/luồng dữ liệu render PNG chuẩn KZTEK):
  - Chốt tên cột Prisma chính thức trên model `Task`: `startedAt` (`DateTime?`), `cancelledAt` (`DateTime?`), `cancelReason` (`String? @db.Text`), đồng thời hỗ trợ alias input `startDate` ở tầng Zod để tương thích ngược; quy định chiến lược migration nullable non-blocking + snapshot DB bắt buộc ở Staging (3.4) và Production (3.5).
  - Thiết kế **1 shared domain helper duy nhất** tại `src/lib/task-lifecycle.ts` (`resolveTaskLifecycleTransition`, `parseOptionalDateInput`, `CANCEL_REASON_MIN_LENGTH = 3`, `CANCEL_REASON_MAX_LENGTH = 1000`) dùng chung cho `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]`, `POST /api/projects/[projectId]/tasks` (và `convert`/`notion/import`).
  - Lập ma trận chi tiết vị trí cần sửa & công thức loại trừ `CANCELLED` + chặn chia 0 phủ đủ 6 cụm (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) và phát hiện bổ sung `src/app/api/admin/projects/route.ts` + `SprintDetailDialog.backlogTasks` + `TaskCard.isOverdue`.
  - Quy định chi tiết cơ chế đồng bộ `startDateLocal` trên `TaskDialog` (từ `PATCH` response & `prevTask` có điều kiện, bổ sung deps `Ctrl+S`), cấm bịa `startedAt` optimistic khi kéo thả `/board`, bọc `text-white` + fix CSS specificity `[data-theme="light"] .p-dropdown-status` trong `globals.css`, đổi `STATUS_COLORS.BACKLOG = "#94a3b8"` trên `Reports`, và bổ sung `invalidateTaskRelatedCaches` trong `src/lib/tab-cache.ts`.
  - Bàn giao checklist chi tiết theo thứ tự `TSK-02` → `TSK-08` cho Senior Developer (Bước 2.1) và checklist review/security (Bước 2.2).
- Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` xuất `.docx` và `.pdf` cho tài liệu tạo mới/cập nhật theo Rule R1.

## Artifact
- `docs/tech/TDD-task-lifecycle-updates.md` (+ `.docx`, `.pdf`)
- `docs/tech/images/TDD-task-lifecycle-updates_mmd01_4e61597d.png` & `docs/tech/images/TDD-task-lifecycle-updates_mmd02_c0f9920d.png` (+ `images/src/`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.6-tech-design.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Chốt tên cột DB `startedAt` (`DateTime?`), `cancelledAt` (`DateTime?`), `cancelReason` (`String? @db.Text`):** Đồng bộ quy ước hậu tố `*At` trên `Task` (`completedAt`, `createdAt`, `updatedAt`); vẫn chấp nhận alias `startDate` ở Zod input để tương thích ngược, response JSON thống nhất dùng `startedAt`.
- **Tách `src/lib/task-lifecycle.ts` làm Shared Domain Helper thuần túy:** Hợp nhất logic validate `CANCELLED` (3–1000 ký tự), khôi phục, xóa `completedAt`, và auto-fill/xóa trống `startedAt` cho cả `PATCH` (`executeTaskPatch` trong `task-activity.ts`), `POST /tasks`, `ticket convert`, và `notion import`, tránh lệch logic giữa 3 route chính.
- **Tách `BOARD_COLUMN_STATUSES` (5 cột) và `TASK_STATUSES`/`STATUSES` (6 trạng thái có `CANCELLED`) trong `src/lib/constants.ts`:** Giúp `statusMeta("CANCELLED")` (`"Đã hủy"`, `#64748b`) hoạt động tự động toàn hệ thống, đồng thời ngăn quick-select của `BoardView`, `NewTaskDialog`, và `SprintDetailDialog` chuyển nhầm sang `CANCELLED` mà không qua form lý do hủy.
- **Khắc phục triệt để 2 bẫy kỹ thuật phát hiện khi đọc code thật:** (1) Thêm rule `[data-theme="light"] .p-dropdown-status .p-dropdown-label` trong `src/app/globals.css` vì rule Light Theme hiện tại có specificity `(0,3,0)` đang thắng `.p-dropdown-status` `(0,2,0)`; (2) Loại `CANCELLED` ở `src/app/api/admin/projects/route.ts` và `my-work-view.tsx` `activeStats` (tab `UNASSIGNED`) bên cạnh 6 cụm chính.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không khảo sát lại để chọn tên field DB (đã chốt `startedAt`, `cancelledAt`, `cancelReason` trên Prisma `Task`, nhận alias `startDate` ở Zod input) và không thiết kế lại API contract hay công thức 6 cụm KPI/Overdue — triển khai đúng theo `docs/tech/TDD-task-lifecycle-updates.md`.
- watch_out: (1) Trong `src/lib/task-lifecycle.ts`, phân biệt rõ `mode: "UPDATE"` chuyển trạng thái khác → `IN_PROGRESS` (auto-fill `now()` chỉ khi `currentStartedAt === null` và user không nhập giá trị mới) với trường hợp task ĐÃ đang ở `IN_PROGRESS` và user chủ động bấm `X` gửi `startedAt: null` (EC-04: giữ `null`, không auto-fill lại); (2) Trong `TaskDialog`, BẮT BUỘC thêm `cancelReason`, `startDateLocal`, `canEdit` vào dependency array của `useEffect` `Ctrl+S`, dùng `isoToLocalDatetimeInput()` theo local time (không dùng `.toISOString().slice(0,16)`), và sửa specificity CSS `[data-theme="light"] .p-dropdown-status` trong `src/app/globals.css`; (3) Trên `/board`, cấm bịa `startedAt` optimistic ở client — luôn thay item từ `PATCH` response, đồng thời gọi `invalidateTaskRelatedCaches` (cập nhật `src/lib/tab-cache.ts`); (4) Nhớ chạy `/verify-pr` (typecheck, lint, build, unit/API tests) toàn PASS và cập nhật `code-graph/CODE-GRAPH.md` + `CODE-GRAPH.pdf` (Rule R3) trước khi kết thúc Bước 2.1.
- next_inputs: `docs/tech/TDD-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`, `docs/design/UI-UX-task-lifecycle-updates.md`, `src/lib/task-activity.ts`, `prisma/schema.prisma`.

## Commit
- Hash: ghi nhận tại commit hoàn tất Bước 1.6
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
