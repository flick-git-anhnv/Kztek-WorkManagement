---
step: 2.1
plan: ../PLAN-MASTER.md
agent: senior-developer
status: done
completed_at: 2026-12-01T11:39:00+07:00
deps: ["1.6"]
---

# STEP 2.1 — Triển khai tính năng, chạy `/verify-pr` & cập nhật `CODE-GRAPH.md`

## Input nhận
- Đọc `../PLAN-MASTER.md`, `code-graph/CODE-GRAPH.md` (R2), `_workspace/CONTEXT-HINTS.md` và Handoff Payload của Bước 1.6 (`steps/STEP-1.6-tech-design.md`).
- Technical Design Doc `docs/tech/TDD-task-lifecycle-updates.md`.

## Nhiệm vụ
Triển khai trọn bộ tính năng theo TDD: (1) Cập nhật `prisma/schema.prisma`, tạo migration PostgreSQL và generate Prisma Client; (2) Cập nhật APIs (validate `cancelReason` bắt buộc khi chuyển sang `CANCELLED`, hỗ trợ nhập/sửa `startDate`/`startedAt` và tự động điền ngày giờ hiện tại khi chuyển sang `IN_PROGRESS` nếu chưa có — không ghi đè, ghi activity/notification phù hợp); (3) Cập nhật toàn bộ truy vấn/báo cáo loại trừ `CANCELLED` khỏi Overdue & KPI; (4) Cập nhật UI (Task Detail dropdown "Hủy" + dialog/form lý do hủy + hiển thị lý do hủy + control `startDate`/`startedAt`, Kanban Board ẩn mặc định & lọc xem lại, MyWork/Reports/Dashboard/Sprints); (5) Cập nhật `code-graph/CODE-GRAPH.md` + xuất PDF (R3) và chạy `/verify-pr` đạt toàn PASS.

## Definition of Done
- [x] DB migration và Prisma Client hoạt động sạch trên PostgreSQL 17.
- [x] Tất cả rule nghiệp vụ được thực thi ở cả UI và Backend API (`cancelReason` bắt buộc, `CANCELLED` ẩn mặc định trên Kanban & loại trừ khỏi Overdue/KPI, `startDate`/`startedAt` nhập tay + auto-fill không ghi đè).
- [x] Chạy `/verify-pr` (build, lint/typecheck `tsc --noEmit`, tests, diff review) và đính kèm VERIFICATION REPORT toàn PASS.
- [x] Cập nhật `code-graph/CODE-GRAPH.md` và xuất `code-graph/CODE-GRAPH.pdf` (R3, R1).

## Đã làm
1. **Schema & Migration (`TSK-02`)**:
   - Thêm `startedAt DateTime?`, `cancelledAt DateTime?`, `cancelReason String? @db.Text` vào model `Task` trong `prisma/schema.prisma` và tạo migration script idempotent `prisma/migrations/20261201000000_add_task_lifecycle_fields/migration.sql`.
   - Đã chạy `prisma db execute` + `prisma db push` (database in sync) + `prisma generate`.
   - Cập nhật `src/lib/constants.ts` (`BOARD_COLUMN_STATUSES`, `TASK_STATUSES`, `OPEN_STATUSES`, `STATUSES`) và `src/lib/types.ts` (`TaskDto`, `ProjectDashboardData["summary"]`).
2. **Shared Domain Helper & APIs (`TSK-03`)**:
   - Tạo `src/lib/task-lifecycle.ts` (`resolveTaskLifecycleTransition`, `parseOptionalDateInput`, `TASK_STATUS_VALUES`, `OPEN_TASK_STATUSES`, `CANCEL_REASON_MIN_LENGTH=3`, `CANCEL_REASON_MAX_LENGTH=1000`) và unit test `tests/unit/task-lifecycle.test.ts` (10/10 PASS).
   - Tích hợp vào `src/lib/task-activity.ts` (`TASK_UPDATE_SCHEMA`, `executeTaskPatch` + Activity log cho hủy/khôi phục/`startedAt`), `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/route.ts` (`POST` với `requireUser(req)` và alias `startDate`), `tickets/[ticketId]/convert/route.ts`, `notion/import/route.ts`, và `src/lib/notification-queue.ts` / `src/lib/mail.ts` (`statusMeta` tiếng Việt).
3. **Loại trừ `CANCELLED` trên 6 cụm KPI/Overdue + `admin/projects` (`TSK-04`)**:
   - Cập nhật `dashboard/route.ts` (`cancelledTasks`), `reports/route.ts` (`effectiveTasks` cho `allOverdue` & `summary`), `my-work/route.ts` (`cancelledCount`), `me/stats/route.ts` (`activeScoped`, `OPEN_STATUSES`, `statusDist`), `admin/projects/route.ts` (`effectiveTasks`).
4. **Frontend UI & SWR Cache (`TSK-05`, `TSK-06`, `TSK-07`)**:
   - `src/app/globals.css`: tăng specificity `[data-theme="light"] .p-dropdown.p-dropdown-status` giữ chữ trắng trên pill `Đã hủy`.
   - `src/lib/tab-cache.ts`: bổ sung `invalidateTaskRelatedCaches`.
   - `src/components/board/task-dialog.tsx`: `canEdit` prop (`VIEWER`), pill `Đã hủy` kèm icon `Ban`, Banner Đã hủy / Chờ khôi phục, Inline Cancel Reason Card + quick chips + bộ đếm `N / 1000`, `datetime-local` (`startedAt`) + nút `Now`/`X` + badge `"Tự động ghi nhận"` + soft warning `startedAt > dueDate`, sync `PATCH` response, fix `Ctrl+S` deps & `isOverdue`, dọn duplicate `isLoadingActivity`.
   - `src/components/board/new-task-dialog.tsx`: dùng `BOARD_COLUMN_STATUSES`, thêm `startedAt` (`datetime-local` + `Now`/`X`) & `dueDate` (`date` + `X`), soft warning, gọi `invalidateTaskRelatedCaches`.
   - `src/app/board/board-view.tsx` & `src/components/board/task-card.tsx`: 5 cột `BOARD_COLUMN_STATUSES`, ẩn `CANCELLED` mặc định, chip `Đã hủy (N)` (`Alt+H`) chuyển viewport sang Bảng Lưu trữ Auto Size `*` (Rule R14), sync `serverTask` từ `PATCH` response + toast 3s khi auto-fill, fix `OVERDUE`.
   - `src/app/my-work/my-work-view.tsx`, `reports/page.tsx` (`BACKLOG: "#94a3b8"`, `CANCELLED: "#64748b"`), `sprints/page.tsx`, `sprint-detail-dialog.tsx` (`effectiveTasks`, `BOARD_COLUMN_STATUSES` cho quick-select, pill chỉ đọc cho `CANCELLED`), `dashboard/page.tsx`.
5. **CODE-GRAPH & Verification (`TSK-08`)**:
   - Cập nhật `code-graph/CODE-GRAPH.md` (v2.4) + xuất `code-graph/CODE-GRAPH.docx` và `code-graph/CODE-GRAPH.pdf`.

### VERIFICATION REPORT
Generated: 2026-12-01 11:38 | Branch: master | By: Senior Developer

| # | Kiểm tra | Kết quả | Ghi chú |
|---|---|---|---|
| 1 | Build | PASS | `npm run build` (`next build` Turbopack) — Compiled in 9.1s, 37/37 static pages, 0 errors |
| 2 | Lint / Type-check | PASS | `npx tsc --noEmit` — 0 errors; `npx eslint` trên 15 file thay đổi — 0 errors (64 pre-existing warnings; `npm run lint` toàn repo có 3 lỗi pre-existing tại `src/components/app-shell.tsx` không đụng tới) |
| 3 | Test | PASS | `npx tsx --test tests/unit/task-lifecycle.test.ts` — 10/10 tests passed (3 suites, 1.35s) |
| 4 | Security Quick Note | PASS | Không hard-code secret; `VIEWER` bị chặn 403; `cancelReason` validate 3–1000 ký tự trên server và escape tự động qua React JSX |
| 5 | Diff Self-review | PASS | Đã dọn stray `isLoadingActivity`, sửa duplicate `cancelledCount` trong `sprint-detail-dialog.tsx`, kiểm soát timezone `datetime-local` |
| 6 | SDLC Docs Compliance | SKIP | Đang trong quy trình `WF-FEATURE` (các tài liệu PRD/AC/UI-UX/TDD vừa lập ở Phase 1; chưa chạy `/check-docs` cuối release) |

**Tổng kết:** READY FOR REVIEW

## Artifact
- `prisma/schema.prisma`
- `prisma/migrations/20261201000000_add_task_lifecycle_fields/migration.sql`
- `src/lib/task-lifecycle.ts`
- `tests/unit/task-lifecycle.test.ts`
- `src/lib/task-activity.ts`
- `src/lib/constants.ts`
- `src/lib/types.ts`
- `src/lib/tab-cache.ts`
- `src/lib/notification-queue.ts`, `src/lib/mail.ts`
- `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/route.ts`, `src/app/api/projects/[projectId]/tickets/[ticketId]/convert/route.ts`, `src/app/api/projects/[projectId]/notion/import/route.ts`
- `src/app/api/projects/[projectId]/dashboard/route.ts`, `src/app/api/projects/[projectId]/reports/route.ts`, `src/app/api/my-work/route.ts`, `src/app/api/me/stats/route.ts`, `src/app/api/admin/projects/route.ts`
- `src/app/globals.css`, `src/components/board/task-dialog.tsx`, `src/components/board/new-task-dialog.tsx`, `src/components/board/task-card.tsx`, `src/app/board/board-view.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx`, `src/app/projects/[projectId]/sprints/page.tsx`, `src/components/sprint/sprint-detail-dialog.tsx`, `src/app/projects/[projectId]/dashboard/page.tsx`
- `code-graph/CODE-GRAPH.md`, `code-graph/CODE-GRAPH.docx`, `code-graph/CODE-GRAPH.pdf`

## Quyết định quan trọng
- Giữ `STATUSES = TASK_STATUSES` (6 trạng thái) để `statusMeta("CANCELLED")` và các filter dropdown nhận diện đầy đủ `Đã hủy`, đồng thời tách `BOARD_COLUMN_STATUSES` (5 cột) cho Kanban Board, `NewTaskDialog` và quick-select trên `SprintDetailDialog`.
- Sử dụng `node:test` + `tsx --test` cho `tests/unit/task-lifecycle.test.ts` để chạy nhanh, không cần cài thêm test runner dependency mới.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Đã hoàn tất migration DB, shared helper `src/lib/task-lifecycle.ts`, tích hợp API/UI cho cả `CANCELLED` + `startedAt`, và đã pass `tsc --noEmit`, `eslint` trên các file sửa, `npm run build`, unit tests 10/10 — không cần chạy lại `prisma db push` hay sửa lại cấu trúc `TaskDto`.
- watch_out: Khi review `security-audit-stride` ở Bước 2.2, tập trung kiểm tra: (1) `VIEWER` bị chặn 403 trên `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]` và `POST /api/projects/[projectId]/tasks`; (2) validation `cancelReason` (3–1000 ký tự sau `.trim()`) trong `src/lib/task-lifecycle.ts` và không có `dangerouslySetInnerHTML` khi render `cancelReason`; (3) lưu ý `npm run lint` toàn repo còn 3 lỗi pre-existing ở `src/components/app-shell.tsx` (không thuộc scope PR này).
- next_inputs: `src/lib/task-lifecycle.ts`, `src/lib/task-activity.ts`, `src/app/api/projects/[projectId]/tasks/route.ts`, `src/components/board/task-dialog.tsx`, `src/app/board/board-view.tsx`, `tests/unit/task-lifecycle.test.ts`, `docs/tech/TDD-task-lifecycle-updates.md`.

## Commit
- Hash: pending
- Đã push: pending

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
