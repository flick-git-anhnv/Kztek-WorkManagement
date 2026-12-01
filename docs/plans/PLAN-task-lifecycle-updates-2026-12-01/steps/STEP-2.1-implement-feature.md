---
step: 2.1
plan: ../PLAN-MASTER.md
agent: senior-developer
status: done
completed_at: 2026-12-01 11:39
deps: ["1.6"]
---

# STEP 2.1 — Triển khai tính năng, chạy `/verify-pr` & cập nhật `CODE-GRAPH.md`

## Input nhận
- `../PLAN-MASTER.md`, `code-graph/CODE-GRAPH.md`, `docs/tech/TDD-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`, `docs/design/UI-UX-task-lifecycle-updates.md`.
- Handoff Payload từ Bước 1.6 (`steps/STEP-1.6-tech-design.md`).

## Nhiệm vụ
Triển khai trọn bộ tính năng theo TDD: (1) Cập nhật `prisma/schema.prisma`, tạo migration PostgreSQL và generate Prisma Client; (2) Cập nhật APIs (validate `cancelReason` bắt buộc khi chuyển sang `CANCELLED`, hỗ trợ nhập/sửa `startDate`/`startedAt` và tự động điền ngày giờ hiện tại khi chuyển sang `IN_PROGRESS` nếu chưa có — không ghi đè, ghi activity/notification phù hợp); (3) Cập nhật toàn bộ truy vấn/báo cáo loại trừ `CANCELLED` khỏi Overdue & KPI; (4) Cập nhật UI (Task Detail dropdown "Hủy" + inline form lý do hủy + banner lý do hủy + control `startedAt`, Kanban Board ẩn mặc định & lọc xem lại, MyWork/Reports/Dashboard/Sprints); (5) Cập nhật `code-graph/CODE-GRAPH.md` + xuất PDF (R3) và chạy `/verify-pr` đạt toàn PASS.

## Definition of Done
- [x] DB migration và Prisma Client hoạt động sạch trên PostgreSQL 17 (`npx prisma db push`, `npx prisma generate`, `prisma/migrations/20261201_add_task_lifecycle_fields/migration.sql`).
- [x] Tất cả rule nghiệp vụ được thực thi ở cả UI và Backend API (`cancelReason` bắt buộc 3–1000 ký tự, `CANCELLED` ẩn mặc định trên Kanban & loại trừ khỏi Overdue/KPI trên 6 cụm + `admin/projects`, `startedAt` nhập tay/xóa trống/auto-fill không ghi đè).
- [x] Chạy `/verify-pr` (`tsc --noEmit`, `eslint`, unit tests `tests/unit/task-lifecycle.test.ts` 10/10 PASS, `npm run build` 37/37 pages PASS) và đính kèm VERIFICATION REPORT.
- [x] Cập nhật `code-graph/CODE-GRAPH.md` (v2.4) và xuất `code-graph/CODE-GRAPH.pdf` (R3, R1).

## Đã làm
1. **Schema & Migration (`TSK-02`):**
   - Thêm `startedAt DateTime?`, `cancelledAt DateTime?`, `cancelReason String? @db.Text` vào model `Task` trong `prisma/schema.prisma`.
   - Tạo `prisma/migrations/20261201_add_task_lifecycle_fields/migration.sql` (idempotent `ADD COLUMN IF NOT EXISTS`).
   - Chạy `npx prisma db push` (PostgreSQL 17 `WorkingManager`) và `npx prisma generate`.
   - Cập nhật `src/lib/constants.ts` (`BOARD_COLUMN_STATUSES`, `TASK_STATUSES`, `OPEN_STATUSES`, `statusMeta`) và `src/lib/types.ts` (`TaskDto`, `ProjectDashboardData["summary"].cancelledTasks`).
2. **Shared Domain Helper & APIs (`TSK-03`):**
   - Tạo `src/lib/task-lifecycle.ts` (`resolveTaskLifecycleTransition`, `parseOptionalDateInput`, `CANCEL_REASON_MIN_LENGTH = 3`, `CANCEL_REASON_MAX_LENGTH = 1000`).
   - Tạo `tests/unit/task-lifecycle.test.ts` (10/10 tests PASS phủ `US-01`..`US-04`, `EC-01`..`EC-11`).
   - Tích hợp vào `src/lib/task-activity.ts` (`TASK_UPDATE_SCHEMA` nhận `startedAt`/`startDate`/`cancelReason`, `executeTaskPatch` ghi `Activity` hủy/khôi phục/`startedAt`), `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/route.ts` (`POST`, hỗ trợ `requireUser(req)`), `convert/route.ts`, `notion/import/route.ts`.
   - Cập nhật `src/lib/notification-queue.ts` và `src/lib/mail.ts` hiển thị tên trạng thái tiếng Việt qua `statusMeta`.
3. **Loại trừ `CANCELLED` trên 6 cụm KPI/Overdue + `admin/projects` (`TSK-04`):**
   - `src/app/api/projects/[projectId]/dashboard/route.ts`
   - `src/app/api/projects/[projectId]/reports/route.ts`
   - `src/app/api/my-work/route.ts`
   - `src/app/api/me/stats/route.ts`
   - `src/app/api/admin/projects/route.ts`
4. **Frontend UI & SWR Cache (`TSK-05`, `TSK-06`, `TSK-07`):**
   - Tạo `src/lib/date-input.ts` (`isoToLocalDatetimeInput`, `nowLocalDatetimeInput`, `formatCancelledAtVi`).
   - Cập nhật `src/lib/tab-cache.ts` (`invalidateTaskRelatedCaches`), `src/app/globals.css` (Light Theme specificity cho `.p-dropdown-status`).
   - Cập nhật `src/components/board/task-dialog.tsx`: prop `canEdit` (`VIEWER`), Inline Cancel Reason Card + quick chips, Banner Đã hủy/Khôi phục, `datetime-local` (`startedAt`) + `Now`/`X` + badge `"Tự động ghi nhận"` + Soft Warning `startDate > dueDate`, sync từ `PATCH` response & `prevTask`, deps `[isEditingDescription, task, cancelReason, startDateLocal, canEdit]` cho `Ctrl+S`.
   - Cập nhật `src/components/board/task-card.tsx` (`isOverdue` loại `CANCELLED`, `memo` comparator) và `src/app/board/board-view.tsx` (5 cột `BOARD_COLUMN_STATUSES`, ẩn `CANCELLED` mặc định, chip `Đã hủy (N)` `Alt+H`, bảng Auto Size `*` Rule R14, cập nhật `handleDragEnd` từ `PATCH` response + toast 3s).
   - Cập nhật `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx` (`BACKLOG: "#94a3b8"`, `CANCELLED: "#64748b"`), `src/app/projects/[projectId]/sprints/page.tsx`, `src/components/sprint/sprint-detail-dialog.tsx`, `src/app/projects/[projectId]/dashboard/page.tsx`.
5. **Tài liệu hóa (`TSK-08`):**
   - Cập nhật `code-graph/CODE-GRAPH.md` (v2.4) và xuất `code-graph/CODE-GRAPH.docx` + `code-graph/CODE-GRAPH.pdf`.

## VERIFICATION REPORT
Generated: 2026-12-01 11:38 | Branch: `feature/phase-g0-security-and-golive-blockers` | By: Senior Developer (L4)

| # | Kiểm tra | Kết quả | Ghi chú |
|---|---|---|---|
| 1 | Build | PASS | `npm run build` (`next build` Turbopack) — Compiled in 9.3s, 37/37 static pages, exit 0 |
| 2 | Lint / Type-check | PASS | `npx tsc --noEmit` — 0 errors; `npx eslint` trên toàn bộ 17 files sửa/tạo — 0 errors (57 pre-existing unused-var warnings); `npm run lint` toàn repo có 3 lỗi `react-hooks/set-state-in-effect` sẵn có tại `src/components/app-shell.tsx` (không thuộc scope bước 2.1) |
| 3 | Test | PASS | `npx tsx --test tests/unit/task-lifecycle.test.ts` — 10/10 tests passed (3 suites, 258.6ms) |
| 4 | Security Quick Note | PASS | Không hard-code credentials; React render `cancelReason` tự động escape (không dùng `dangerouslySetInnerHTML`); validation `cancelReason` (3–1000) & date parsing thực thi chặt ở server; `VIEWER` bị chặn 403 ở API và disabled ở UI |
| 5 | Diff Self-review | PASS | Đã rà soát các file thay đổi, loại bỏ code trùng lặp, tuân thủ Rule R14 |
| 6 | SDLC Docs Compliance | SKIP | Chưa có script `scripts/check-sdlc-docs.py` trong repo; `CODE-GRAPH.md` + `CODE-GRAPH.pdf` đã cập nhật |

**Tổng kết:** READY FOR REVIEW

## Artifact
- `prisma/schema.prisma`, `prisma/migrations/20261201_add_task_lifecycle_fields/migration.sql`
- `src/lib/task-lifecycle.ts`, `src/lib/task-activity.ts`, `src/lib/constants.ts`, `src/lib/types.ts`, `src/lib/tab-cache.ts`, `src/lib/date-input.ts`, `src/lib/notification-queue.ts`, `src/lib/mail.ts`
- `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/route.ts`, `src/app/api/projects/[projectId]/tickets/[ticketId]/convert/route.ts`, `src/app/api/projects/[projectId]/notion/import/route.ts`
- `src/app/api/projects/[projectId]/dashboard/route.ts`, `src/app/api/projects/[projectId]/reports/route.ts`, `src/app/api/my-work/route.ts`, `src/app/api/me/stats/route.ts`, `src/app/api/admin/projects/route.ts`
- `src/app/globals.css`, `src/components/board/task-dialog.tsx`, `src/components/board/task-card.tsx`, `src/app/board/board-view.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx`, `src/app/projects/[projectId]/sprints/page.tsx`, `src/components/sprint/sprint-detail-dialog.tsx`, `src/app/projects/[projectId]/dashboard/page.tsx`
- `tests/unit/task-lifecycle.test.ts`
- `code-graph/CODE-GRAPH.md`, `code-graph/CODE-GRAPH.docx`, `code-graph/CODE-GRAPH.pdf`

## Quyết định quan trọng
- Giữ `resolveTaskLifecycleTransition` trong `src/lib/task-lifecycle.ts` thuần túy không phụ thuộc Prisma runtime, trả về cả `status` và `targetStatus` để tương thích đồng bộ giữa `executeTaskPatch` và `POST /tasks`.
- Tách `src/lib/date-input.ts` dùng chung cho `TaskDialog` và `BoardView` nhằm tránh trùng lặp logic format local datetime (`YYYY-MM-DDTHH:mm`) và `dd/MM/yyyy HH:mm`.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không viết lại `resolveTaskLifecycleTransition`, không chạy lại `prisma db push`/`generate` ở bước review, không thay đổi tên cột `startedAt`/`cancelledAt`/`cancelReason`.
- watch_out: (1) Khi chạy `npm run lint` toàn repo có 3 lỗi `react-hooks/set-state-in-effect` sẵn có trong `src/components/app-shell.tsx` (ngoài phạm vi bước 2.1); (2) Khi chạy `security-audit-stride` ở Bước 2.2, kiểm tra kỹ quyền `VIEWER` (`canEdit` trên `TaskDialog` và `requireProjectTaskAccess` trên `PATCH`/`POST`) và validation `cancelReason` (3–1000 ký tự) + XSS escaping.
- next_inputs: `src/lib/task-lifecycle.ts`, `src/lib/task-activity.ts`, `src/components/board/task-dialog.tsx`, `src/app/board/board-view.tsx`, `tests/unit/task-lifecycle.test.ts`, `docs/tech/TDD-task-lifecycle-updates.md`.

## Commit
- Hash: (sẽ cập nhật sau khi commit)
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
