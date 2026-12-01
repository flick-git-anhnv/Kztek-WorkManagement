# TDD-task-lifecycle-updates: Thiết kế Kỹ thuật — Trạng thái "Đã hủy" & Ngày bắt đầu thực hiện

> **Phiên bản:** 1.0 | **Ngày lập:** 2026-12-01 | **Người lập:** Tech Lead (L3)  
> **Workflow:** `WF-FEATURE` | **Priority:** `P1 (High)` | **Plan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`

---

## 1. Tham chiếu & Giả định Kiến trúc

### 1.1. Tài liệu đầu vào
- **PRD:** [PRD-task-lifecycle-updates.md](../prd/PRD-task-lifecycle-updates.md) (v1.0)
- **User Stories & Acceptance Criteria:** [AC-task-lifecycle-updates.md](../specs/AC-task-lifecycle-updates.md) (v1.0)
- **UI/UX Design Spec:** [UI-UX-task-lifecycle-updates.md](../design/UI-UX-task-lifecycle-updates.md) (v1.0)
- **Resource & Sprint Plan:** [RESOURCE-task-lifecycle-updates.md](../planning/RESOURCE-task-lifecycle-updates.md) | [SPRINT-task-lifecycle-updates.md](../planning/SPRINT-task-lifecycle-updates.md) (`SPRINT-2026-12-W1`)
- **Codebase Graph:** [CODE-GRAPH.md](../../code-graph/CODE-GRAPH.md) (v2.3)

### 1.2. Giả định đã chốt (Assumptions Lock)
1. **Không thay đổi công nghệ lõi:** Giữ nguyên kiến trúc Next.js 16 App Router + Prisma ORM 7 (`@prisma/adapter-pg`) + PostgreSQL 17 (`WorkingManager`) + Custom SWR Cache (`src/lib/tab-cache.ts`) + SSE Event Bus (`src/lib/bus.ts`). Không escalate CTO.
2. **Không backfill dữ liệu cũ:** Các task đã tồn tại trước khi migrate giữ nguyên `startedAt = NULL`, `cancelReason = NULL`, `cancelledAt = NULL`.
3. **Phạm vi thực thi:** Single-owner Senior Developer triển khai trọn gói ở Bước 2.1 (Web + Backend API + PostgreSQL schema), chưa mở rộng sang app C# Avalonia Mobile trong đợt này.

---

## 2. Goals & Non-goals Kỹ thuật

### Goals
- **G-TECH-01:** Chốt schema PostgreSQL/Prisma cho 3 cột nullable mới trên `Task` (`startedAt`, `cancelReason`, `cancelledAt`) và giá trị trạng thái `"CANCELLED"` mà không gây lock bảng hay mất dữ liệu.
- **G-TECH-02:** Hợp nhất toàn bộ logic validation `CANCELLED` (bắt buộc `cancelReason` dài 3–1000 ký tự sau `.trim()`) và logic `startedAt` (nhập tay / xóa trống / auto-fill khi chuyển sang `IN_PROGRESS` chỉ khi `null`) vào **1 shared domain helper duy nhất** (`src/lib/task-lifecycle.ts`), dùng chung cho cả 3 endpoint `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]`, và `POST /api/projects/[projectId]/tasks` (cùng các luồng tạo task phụ như ticket convert / notion import).
- **G-TECH-03:** Cập nhật nhất quán công thức loại trừ `CANCELLED` khỏi Overdue, Urgent, KPI, Sprint Points và chặn chia cho 0 tại đủ **6 cụm chính** (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) và điểm bổ sung `admin/projects`.
- **G-TECH-04:** Đồng bộ state `TaskDialog` (`startDateLocal`, `cancelReason`), vô hiệu hóa optimistic bịa timestamp khi kéo thả `/board`, khắc phục specificity CSS Light Theme trên pill `Đã hủy`, đổi `STATUS_COLORS.BACKLOG = "#94a3b8"` trên `Reports`, và chuẩn hóa invalidation SWR cache + SSE.

### Non-goals
- Không đổi cột `Task.status` từ `String` sang PostgreSQL `ENUM`.
- Không xây dựng quy trình phê duyệt hủy task đa cấp hoặc thao tác hủy hàng loạt (bulk cancel).
- Không thay đổi vòng đời `Project.status` hoặc `CustomerTicket.status`.

---

## 3. Kiến trúc Đề xuất & Quyết định Thiết kế

### 3.1. Chốt tên Field Database (`startedAt` vs `startDate`)
- **Quyết định:** Chọn **`startedAt`** (`DateTime?`) là tên cột chính thức trên Prisma/PostgreSQL và trường chính thức trên `TaskDto`, đi kèm `cancelReason` (`String? @db.Text`) và `cancelledAt` (`DateTime?`).
- **Lý do kỹ thuật:**
  1. Model `Task` trong `prisma/schema.prisma` đang dùng quy ước hậu tố `*At` cho toàn bộ mốc sự kiện thực tế vòng đời task (`completedAt`, `createdAt`, `updatedAt`), trong khi `startDate`/`endDate` là quy ước của `Sprint`. Việc dùng `startedAt` đồng bộ 100% với `completedAt` và `cancelledAt`.
  2. **Tương thích đầu vào API:** Ở tầng Zod input (`TASK_UPDATE_SCHEMA` và `createTaskSchema`), hệ thống chấp nhận chính thức `startedAt`, đồng thời hỗ trợ alias tùy chọn `startDate` (`rawStartedAt = data.startedAt !== undefined ? data.startedAt : data.startDate`). Response JSON luôn trả chuẩn `task.startedAt`, `task.cancelReason`, `task.cancelledAt`.

### 3.2. Kiến trúc Shared Domain Helper & Luồng API Thống nhất

![Hình 1: Kiến trúc Shared Domain Helper dùng chung cho 3 API endpoints](images/TDD-task-lifecycle-updates_mmd01_4e61597d.png)

*Giải thích kiến trúc:* Toàn bộ quy tắc chuyển trạng thái sang `CANCELLED`, khôi phục từ `CANCELLED`, dọn `completedAt`, và auto-fill/bảo vệ `startedAt` được tập trung tại module thuần túy `src/lib/task-lifecycle.ts` (không phụ thuộc Prisma runtime, dễ unit test). Cả 2 route `PATCH` đi qua `executeTaskPatch()` trong `src/lib/task-activity.ts` và route `POST` tạo mới task đều gọi cùng hàm `resolveTaskLifecycleTransition()`, triệt tiêu hoàn toàn nguy cơ lệch rule giữa các endpoint (`RSK-02`, `EC-10`, `EC-11`).

### 3.3. Luồng Đồng bộ UI, Server Response & SWR Cache

![Hình 2: Luồng đồng bộ UI state, Server Response, SSE Bus và SWR Cache](images/TDD-task-lifecycle-updates_mmd02_c0f9920d.png)

*Giải thích đồng bộ:* Khi kéo thả card sang `IN_PROGRESS` trên `/board`, client chỉ optimistic `status` và `position`; ngay khi nhận `200 OK`, client thay thế item trong cache bằng object `task` từ server và bật toast nếu vừa auto-fill `startedAt`. Trên `TaskDialog`, `handleSave()` sync trực tiếp `startDateLocal` từ response và cho phép sync an toàn khi prop `task` re-fetch mà không ghi đè dữ liệu người dùng đang chỉnh sửa dở.

---

## 4. Thay đổi Database Schema & Kế hoạch Migration

### 4.1. Thay đổi trên `prisma/schema.prisma` (Model `Task`)
Cập nhật model `Task` (hiện ở dòng 175–213):

```prisma
model Task {
  // ... các trường hiện hữu giữ nguyên ...
  status       String    @default("TODO") // BACKLOG | TODO | IN_PROGRESS | IN_REVIEW | DONE | CANCELLED
  // ...
  dueDate      DateTime?
  startedAt    DateTime?
  completedAt  DateTime?
  cancelledAt  DateTime?
  cancelReason String?   @db.Text
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  // giữ nguyên các relations và @@index([projectId, status]) ...
}
```

> **Lưu ý PostgreSQL 17:** Cả 3 cột mới đều nullable và không có `DEFAULT` volatile, nên lệnh `ALTER TABLE "Task" ADD COLUMN ...` chỉ cập nhật metadata tức thì (< 10ms), không viết lại bảng và không gây downtime khóa bảng. `Task.status` vẫn là `String` và đã có sẵn `@@index([projectId, status])` phục vụ các truy vấn `status NOT IN ('DONE', 'CANCELLED')`.

### 4.2. SQL Migration Script dự kiến

```sql
-- Migration: add_task_lifecycle_fields
ALTER TABLE "Task"
  ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;
```

### 4.3. Kế hoạch Migration & Rollback (Staging Bước 3.4 & Production Bước 3.5)
Khảo sát thực tế thư mục `prisma/` cho thấy dự án hiện chưa có thư mục `prisma/migrations/` (đang dùng `prisma db push` trong `package.json`). Để vừa tương thích local dev vừa bảo đảm chuẩn deploy an toàn ở Bước 3.4 và 3.5:

1. **Chuẩn bị ở Bước 2.1 (Local Dev):**
   - Cập nhật `prisma/schema.prisma`, chạy `npx prisma db push` trên DB local để verify schema, chạy `npx prisma generate` để sinh lại `src/generated/prisma/`.
   - Khởi tạo thư mục migration chuẩn (hoặc baseline SQL migration `prisma/migrations/.../migration.sql` chứa đúng 3 lệnh `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) để DevOps có script DDL kiểm soát được khi chạy ở Staging/Production.
2. **Triển khai Staging (Bước 3.4):**
   - **Bắt buộc tạo snapshot/backup DB Staging trước khi migrate** (dùng `scripts/backup-postgres.sh` / `scripts/backup-postgres.ps1` hoặc `pg_dump -Fc`).
   - Nếu DB Staging chưa có bảng `_prisma_migrations`, thực hiện `prisma migrate resolve --applied <baseline>` (hoặc chạy trực tiếp DDL idempotent `ADD COLUMN IF NOT EXISTS` đã kiểm duyệt rồi `prisma migrate deploy`) và `npx prisma generate`.
   - Kiểm tra dữ liệu cũ: `SELECT COUNT(*) FROM "Task" WHERE "startedAt" IS NOT NULL OR "cancelledAt" IS NOT NULL;` phải bằng `0` trước khi test nghiệp vụ mới; xác nhận không mất bất kỳ bản ghi `Task` hay `Activity` nào.
3. **Triển khai Production (Bước 3.5):**
   - **Bắt buộc tạo snapshot/backup DB Production đầy đủ trước khi chạy migration.**
   - Thực thi migration đã kiểm chứng từ Staging + `npx prisma generate`, sau đó deploy bản build Next.js mới và theo dõi log API/Prisma.
4. **Kế hoạch Rollback (nếu phát hiện lỗi P0 sau release):**
   - Tạm rollback container/app về tag phiên bản trước: nhờ 3 cột mới đều nullable nên app cũ vẫn đọc/ghi bình thường (trừ khi đã phát sinh task mang `status = 'CANCELLED'` — nếu cần rollback hoàn toàn DB, khôi phục từ snapshot ngay trước bước migrate hoặc chuyển các task `'CANCELLED'` về `'BACKLOG'` trước khi hạ app).

---

## 5. Thiết kế Shared Domain Helper (`src/lib/task-lifecycle.ts`) & API Contract

### 5.1. Đặc tả `src/lib/task-lifecycle.ts`
Tập trung toàn bộ rule nghiệp vụ và validation vào 1 module dùng chung:

```typescript
export const TASK_STATUS_VALUES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
  "CANCELLED",
] as const;

export const OPEN_TASK_STATUSES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
] as const;

export const CANCEL_REASON_MIN_LENGTH = 3;
export const CANCEL_REASON_MAX_LENGTH = 1000;
```

#### Quy tắc xử lý chi tiết trong `resolveTaskLifecycleTransition(params)`
- **Đầu vào (`params`):**
  - `mode`: `"CREATE" | "UPDATE"`
  - `currentStatus`: `string | null` (với `CREATE` truyền `null`)
  - `currentStartedAt`: `Date | null`
  - `currentCancelledAt`: `Date | null`
  - `currentCancelReason`: `string | null`
  - `currentCompletedAt`: `Date | null`
  - `nextStatus?`: `string`
  - `nextStartedAt?`: `Date | null` (`undefined` = không truyền; `null` = chủ động xóa trống; `Date` = giá trị nhập mới)
  - `nextCancelReason?`: `string | null` (`undefined` = không truyền; `null` hoặc `string` = giá trị gửi lên)
  - `now?`: `Date` (mặc định `new Date()`, cho phép inject khi chạy unit test)

- **Logic quyết định (`CANCELLED`, `cancelReason`, `cancelledAt`, `completedAt`):**
  1. `targetStatus = params.nextStatus ?? params.currentStatus ?? "TODO"`.
  2. `statusChanged = params.mode === "CREATE" ? true : params.nextStatus !== undefined && params.nextStatus !== params.currentStatus`.
  3. **Khi `targetStatus === "CANCELLED"`:**
     - Nếu `params.mode === "CREATE"` hoặc `statusChanged` (`currentStatus !== "CANCELLED"` → `"CANCELLED"`): **BẮT BUỘC** `params.nextCancelReason` là chuỗi có độ dài sau `.trim()` nằm trong `[3, 1000]`. Nếu thiếu hoặc ngoài biên → trả `{ ok: false, status: 400, error: "..." }`.
     - Nếu `params.mode === "UPDATE"` và `!statusChanged` (`currentStatus === "CANCELLED"` giữ nguyên — **EC-02**):
       - Nếu `params.nextCancelReason === undefined`: giữ nguyên `currentCancelReason` và `currentCancelledAt` (không reset `cancelledAt`).
       - Nếu `params.nextCancelReason !== undefined` (kể cả `""` hoặc `null`): validate lại độ dài sau `.trim()` trong `[3, 1000]`; sai → trả `400`.
     - Khi hợp lệ: gán `completedAt = null` (**EC-03**), `cancelledAt = (mode === "CREATE" || currentStatus !== "CANCELLED") ? now : (currentCancelledAt ?? now)`, `cancelReason = trimmed`.
  4. **Khi `targetStatus !== "CANCELLED"`:**
     - Nếu `currentStatus === "CANCELLED"` (**EC-01** khôi phục): đặt `cancelReason = null`, `cancelledAt = null` trên bảng `Task` (vẫn bảo toàn lịch sử hủy trong bảng `Activity`).
     - Xử lý `completedAt`: nếu `targetStatus === "DONE"` và (`mode === "CREATE"` hoặc `currentStatus !== "DONE"`) → `now`; nếu `targetStatus !== "DONE"` → `null` (khi `mode === "CREATE"` hoặc `currentStatus === "DONE"`).

- **Logic quyết định `startedAt` (Chống mọi lỗ hổng `US-04`, `EC-04`, `EC-05`):**
  1. Xác định `transitionedToInProgress = (params.mode === "CREATE" && targetStatus === "IN_PROGRESS") || (params.mode === "UPDATE" && params.currentStatus !== "IN_PROGRESS" && targetStatus === "IN_PROGRESS")`.
  2. Nếu `params.nextStartedAt instanceof Date`:
     - **Luôn ưu tiên lưu `params.nextStartedAt`** (giá trị người dùng nhập tay hoặc sửa thủ công), dù đang ở trạng thái nào hay DB đang có giá trị cũ.
  3. Nếu `params.nextStartedAt === undefined`:
     - Nếu `transitionedToInProgress && params.currentStartedAt === null` → **Auto-fill `startedAt = now`**, đặt cờ `autoFilledStartedAt = true`.
     - Ngược lại (bao gồm trường hợp DB đã có `T1` từ trước — **EC-05**, hoặc lùi từ `IN_PROGRESS` về `TODO`) → giữ nguyên `params.currentStartedAt` (`autoFilledStartedAt = false`).
  4. Nếu `params.nextStartedAt === null` (client gửi `null` từ form `TaskDialog`/`NewTaskDialog`):
     - Nếu `transitionedToInProgress && params.currentStartedAt === null` → Hiểu là user chuyển từ trạng thái khác sang `IN_PROGRESS` trong khi chưa từng có `startedAt` và để trống ô nhập → **Auto-fill `startedAt = now`**, đặt cờ `autoFilledStartedAt = true`.
     - Ngược lại (task **đã đang** ở `IN_PROGRESS` rồi user bấm `X` xóa trống — **EC-04**; hoặc task đã từng có `startedAt` và user chủ động bấm `X` xóa trong lúc lưu) → **Tôn trọng thao tác xóa, lưu `startedAt = null`** và **KHÔNG** tự động điền lại.

> **Bảo đảm Timezone (`BD-03`):** API chấp nhận ISO 8601 UTC string (ví dụ `"2026-12-01T01:30:00.000Z"`), datetime local không offset (fallback parse), hoặc chuỗi ngày `YYYY-MM-DD`, hoặc `null`. Frontend `TaskDialog` và `NewTaskDialog` BẮT BUỘC convert giá trị `<Input type="datetime-local" />` qua `new Date(localValue).toISOString()` trước khi gửi API để server không hiểu lệch múi giờ UTC+7.

### 5.2. Hợp đồng 3 API Endpoints chính & Các Route tạo Task phụ

| Endpoint | Thay đổi Input / Zod Schema | Xử lý Backend & Response | Mã lỗi bắt buộc |
|---|---|---|---|
| **`PATCH /api/tasks/[taskId]`**<br>(`src/app/api/tasks/[taskId]/route.ts`) | Dùng chung `TASK_UPDATE_SCHEMA` trong `src/lib/task-activity.ts`:<br>- `status`: mở rộng `z.enum([...TASK_STATUS_VALUES])`<br>- `cancelReason`: `z.string().max(2000).nullable().optional()` (độ dài 3..1000 kiểm tra chính xác ở domain helper sau `.trim()`)<br>- `startedAt`: `optionalNullableDateSchema`<br>- `startDate`: `optionalNullableDateSchema` (alias tương thích) | Gọi `requireProjectTaskAccess(user, projectId, taskId, { requireEdit: true })` → gọi `executeTaskPatch()` → gọi `resolveTaskLifecycleTransition({ mode: "UPDATE", ... })`.<br>Response `200`: `{ task }` gồm đầy đủ `startedAt`, `cancelledAt`, `cancelReason`, `completedAt`. | `400`: Thiếu/`cancelReason` < 3 hoặc > 1000 ký tự, ngày sai định dạng.<br>`401`: Chưa đăng nhập.<br>`403`: Role `VIEWER` hoặc ngoài dự án.<br>`404`: Không thấy task. |
| **`PATCH /api/projects/[projectId]/tasks/[taskId]`**<br>(`src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`) | Dùng chung 100% `TASK_UPDATE_SCHEMA` & `executeTaskPatch()` từ `src/lib/task-activity.ts`.<br>*(Lưu ý cải tiến error message Zod: trả message lỗi cụ thể từ `parsed.error.issues[0]?.message` nếu ngày không hợp lệ)* | Giống hệt `PATCH /api/tasks/[taskId]`; ghi `Activity` chi tiết, gọi `publish(projectId, { type: "TASK_CHANGED", ... })` và `notifyTaskStatusChanged(...)`. | Giống `PATCH /api/tasks/[taskId]`. |
| **`POST /api/projects/[projectId]/tasks`**<br>(`src/app/api/projects/[projectId]/tasks/route.ts`) | Mở rộng `createTaskSchema`:<br>- `status`: `z.enum([...TASK_STATUS_VALUES]).default("TODO")`<br>- `cancelReason`: `z.string().max(2000).nullable().optional()`<br>- `startedAt` & alias `startDate`: `optionalNullableDateSchema`<br>*(Chuẩn hóa `requireUser(req)` để hỗ trợ cả Bearer token như route GET/PATCH)* | Kiểm tra `checkUserPermission(user.id, "tasks.create", ...)` → gọi **`resolveTaskLifecycleTransition({ mode: "CREATE", ... })`** TRƯỚC khi mở `$transaction` tạo task.<br>Ghi `startedAt`, `cancelledAt`, `cancelReason`, `completedAt` và `Activity` (`CREATED` + chi tiết lý do hủy hoặc auto-fill). Response `201`: `{ task }`. | `400`: Tạo ở `CANCELLED` thiếu/sai `cancelReason` (`EC-11`), ngày không hợp lệ.<br>`403`: Không có quyền `tasks.create` (`VIEWER`). |
| **`POST /api/projects/[projectId]/tickets/[ticketId]/convert`** & **`notion/import`** | Giữ schema hiện có, truyền `status` qua `resolveTaskLifecycleTransition({ mode: "CREATE", ... })` khi insert `Task`. | Đảm bảo task convert hoặc import với `status = "IN_PROGRESS"` được ghi nhận `startedAt = now()` nhất quán. | Giữ nguyên mã lỗi hiện tại. |

### 5.3. Chuẩn hóa `Activity` Log & Notification Labels
- Trong `src/lib/task-activity.ts`:
  - Khi `STATUS_CHANGED` sang `CANCELLED`: `detail = "chuyển trạng thái từ ${statusMeta(task.status).label} sang Đã hủy (Lý do: ${resolvedCancelReason})"`.
  - Khi sửa `cancelReason` lúc giữ nguyên `CANCELLED`: `detail = "cập nhật lý do hủy: \"${truncateText(resolvedCancelReason, 120)}\""`.
  - Khi khôi phục từ `CANCELLED` sang trạng thái khác: `detail = "chuyển trạng thái từ Đã hủy sang ${statusMeta(targetStatus).label} (khôi phục công việc)"`.
  - Khi `startedAt` đổi: so sánh chính xác đến từng phút (`toDateTimeMinuteKey`) để không tạo activity giả:
    - Auto-fill: `"tự động ghi nhận ngày bắt đầu thực hiện (${formatDateTimeVi(next)})"`.
    - Nhập/sửa/xóa tay: `"đặt ngày bắt đầu..."` / `"đổi ngày bắt đầu từ ... sang ..."` / `"đã xóa ngày bắt đầu thực hiện"`.
- Trong `src/lib/notification-queue.ts` (`handleTaskStatusChanged`) và `src/lib/mail.ts` (`generateStatusChangedEmailHtml`, `sendStatusChangedEmail`): map `job.oldStatus` / `job.newStatus` qua `statusMeta(...).label` khi hiển thị thông báo tiếng Việt (ví dụ `Đã hủy` thay vì `CANCELLED` thô).

---

## 6. Ma trận Công thức Overdue, Urgent & KPI (6 Cụm + Điểm bổ sung)

> **Quy ước hằng số dùng chung (`src/lib/constants.ts`):**
> - `BOARD_COLUMN_STATUSES`: `["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]` (5 cột Kanban mặc định).
> - `TASK_STATUSES` (và `STATUSES`): 6 trạng thái gồm 5 trạng thái trên + `{ id: "CANCELLED", label: "Đã hủy", color: "#64748b" }`.
> - `OPEN_STATUSES`: `["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW"]`.
> - `EffectiveTasks`: Tập các task có `status !== "CANCELLED"`.
> - **Quy tắc chặn chia 0:** Mọi phép tính `%` bắt buộc kiểm tra `denominator > 0 ? Math.round((numerator / denominator) * 100) : 0` (trừ `onTimeRate` trả về `null` khi `completedWithDue === 0`).

| Cụm | File & Vị trí Code chính xác | Logic / Truy vấn hiện tại (Lỗi) | Công thức & Điều kiện chuẩn bắt buộc (Mới) | Chặn chia 0 |
|---|---|---|---|---|
| **1. Project Dashboard** | `src/app/api/projects/[projectId]/dashboard/route.ts`<br>(lines 152–446) & `src/app/projects/[projectId]/dashboard/page.tsx` | - `taskGroupByStatus` cộng tất cả vào `totalTasks` & `totalStoryPoints`.<br>- `taskGroupByPriority` & `taskGroupByType` không lọc `CANCELLED`.<br>- `overdueCount`, `urgentCount`, `overdueGroupByAssignee`, `urgentAndOverdueList` lọc `status: { not: "DONE" }`.<br>- `memberWorkloads` & `activeSprint` cộng tất cả status. | - `cancelledTasks = statusCountMap["CANCELLED"] ?? 0`.<br>- `totalTasks` = tổng `_count._all` của `status !== "CANCELLED"`.<br>- `totalStoryPoints` = tổng `_sum.storyPoints` của `status !== "CANCELLED"`.<br>- `taskGroupByPriority` & `taskGroupByType`: thêm `where: { projectId: targetProjectId, status: { not: "CANCELLED" } }`.<br>- `overdueCount`, `urgentCount`, `overdueGroupByAssignee`, `urgentAndOverdueList`: sửa sang `status: { notIn: ["DONE", "CANCELLED"] }`.<br>- `memberWorkloads` & `activeSprintDto`: thêm `if (status === "CANCELLED") continue;` (hoặc filter ở query).<br>- `statusDistribution`: map đủ `TASK_STATUSES` (có `Đã hủy` `#64748b` để tham khảo). | `totalTasks > 0 ? ... : 0`<br>`totalStoryPoints > 0 ? ... : 0`<br>`totalMemberTasks > 0 ? ... : 0` |
| **2. Project Reports** | `src/app/api/projects/[projectId]/reports/route.ts`<br>(lines 48–236) & `src/app/projects/[projectId]/reports/page.tsx` (lines 126–423) | - `burndown` & `velocity` cộng tất cả `sprintTasks`.<br>- `accountReports` tính `totalAssigned`, `totalPoints`, `priorityBreakdown` trên toàn bộ `myTasks` (gồm cả `CANCELLED`).<br>- `overdueTasks` & `allOverdue` chỉ check `t.status === "DONE"`.<br>- `summary.total` & `summary.totalPoints` cộng cả `CANCELLED`.<br>- UI `STATUS_COLORS.BACKLOG = "#64748b"`. | - Tạo `effectiveTasks = tasks.filter(t => t.status !== "CANCELLED")`.<br>- `burndown` & `velocity`: lọc trên `effectiveTasks` (`committed` và `totalPoints` giảm khi hủy task trong Sprint).<br>- `workload` & `priorityDist`: dùng `OPEN_STATUSES` (tự loại `CANCELLED`).<br>- `accountReports`: lọc `myTasks` theo `t.status !== "CANCELLED"`; tách `cancelledCount`; `overdueTasks` bỏ qua khi `["DONE", "CANCELLED"].includes(t.status)` hoặc `!t.dueDate`.<br>- `summary`: `total = effectiveTasks.length`, `totalPoints` trên `effectiveTasks`, `allOverdue` loại `CANCELLED`, thêm `cancelled`.<br>- UI `reports/page.tsx`: đổi `STATUS_COLORS.BACKLOG = "#94a3b8"`, thêm `CANCELLED: "#64748b"`. | `myTasks.length > 0 ? ... : 0`<br>`totalPoints > 0 ? ... : 0`<br>`data.summary.total > 0 ? ... : 0`<br>`denom = Math.max(1, totalAssigned)` |
| **3. My Work** | `src/app/api/my-work/route.ts` (lines 103–142) & `src/app/my-work/my-work-view.tsx` (lines 90–205, 276–316, 715–718, 895–903) | - Vòng lặp `stats` dùng `else` của `DONE` khiến `CANCELLED` cộng vào `todoCount`, `overdueCount`, `dueTodayCount`.<br>- `stats.total = tasks.length`.<br>- `activeStats` (tab `UNASSIGNED`) lặp lỗi tương tự.<br>- `filteredTasks` chưa ẩn `CANCELLED` khi `"ALL"`, và `OVERDUE`/`DUE_TODAY` chỉ check `!== "DONE"`. | - Backend `api/my-work`: nếu `t.status === "CANCELLED"` thì `cancelledCount++; continue;`; `stats.total = tasks.length - cancelledCount`, bổ sung `stats.cancelled = cancelledCount`.<br>- Frontend `activeStats`: xử lý `CANCELLED` giống hệt backend.<br>- Frontend `filteredTasks`: khi `selectedStatusFilter === "ALL"`, ẩn `task.status === "CANCELLED"`; khi `"CANCELLED"`, chỉ hiện task hủy; khi `"OVERDUE"` / `"DUE_TODAY"`, loại cả `DONE` và `CANCELLED`.<br>- `TaskItemRow`: `isOverdue`/`isDueToday` thêm `!isCancelled`; ẩn/disable quick-toggle thành icon `Ban`. | `effectiveTasks.length > 0 ? ... : 0` (trong grouped project header) |
| **4. Me Stats** | `src/app/api/me/stats/route.ts` (lines 6, 218–245) & `src/app/projects/[projectId]/my-stats/page.tsx` | - `openTasks`, `overdue`, `upcoming`, `memberDist.open` đã dùng `OPEN_STATUSES` (tốt).<br>- **Lỗi ở `scoped` & `projectDist`:** `scoped` không loại `CANCELLED`, và `projectDist[].open` dùng `t.status !== "DONE"` nên đếm nhầm `CANCELLED` là việc đang mở! | - Import `OPEN_STATUSES` từ `@/lib/constants`.<br>- Tạo `activeScoped = scoped.filter(t => t.status !== "CANCELLED")`.<br>- `projectDist`: tính `mine = activeScoped.filter(t => t.project.id === p.id)`; `total: mine.length`; `open: mine.filter(t => OPEN_STATUSES.includes(t.status)).length`.<br>- `statusDist`: map theo `TASK_STATUSES` trên `scoped` để biểu đồ hiển thị tách bạch mục `Đã hủy` (`#64748b`).<br>- `summary.scopedTotal = activeScoped.length` (tổng hiệu lực), bổ sung `summary.scopedCancelled = scoped.length - activeScoped.length`. | `completedWithDue.length > 0 ? ... : null`<br>`p.total > 0` (đã filter trước khi render bar) |
| **5. Sprints** | `src/app/projects/[projectId]/sprints/page.tsx` (lines 154–162, 228–288) & `src/components/sprint/sprint-detail-dialog.tsx` (lines 126–255, 817, 1039–1042, 1179–1194) | - `sprintStats` & `SprintDetailDialog.stats` cộng cả `CANCELLED` vào `total`, `totalCount`, `priorityCounts`, `typeCounts`, `workloads`.<br>- `backlogTasks` lọc `!t.sprintId && t.status !== "DONE"` (lọt `CANCELLED`).<br>- `isOverdue` trên dòng task Sprint không loại `CANCELLED`. | - `effectiveTasks = sprintTasks.filter(t => t.status !== "CANCELLED")` dùng cho toàn bộ `count`, `total` points, `progress`, `taskProgress`, `workloads`, `priorityCounts`, `typeCounts`.<br>- Thêm `cancelledCount` để hiển thị tab lọc `Đã hủy (N)` trong `SprintDetailDialog`.<br>- `backlogTasks`: thêm `&& t.status !== "CANCELLED"`.<br>- `isOverdue`: `!isDone && t.status !== "CANCELLED"`.<br>- Quick status select trên dòng Sprint chỉ cho chọn `BOARD_COLUMN_STATUSES`; task đang `CANCELLED` hiển thị pill chỉ đọc. | `stats.total > 0 ? ... : 0`<br>`stats.count > 0 ? ... : 0`<br>`w.total > 0 ? ... : 0` |
| **6. Kanban Board** | `src/app/board/board-view.tsx` (lines 483–567, 650, 688, 1210, 1248) & `src/components/board/task-card.tsx` (line 36) | - Board dùng `STATUSES` cho cột Kanban.<br>- `timeFilter === "OVERDUE"` chỉ check `t.status === "DONE"`.<br>- `TaskCard.isOverdue` chỉ check `task.status !== "DONE"`. | - Cột Kanban dùng `BOARD_COLUMN_STATUSES` (5 cột).<br>- Khi `statusFilter === "ALL"`, loại `t.status === "CANCELLED"`.<br>- Khi `statusFilter === "CANCELLED"`, chuyển viewport sang Bảng Lưu trữ Auto Size `*` (Rule R14).<br>- `timeFilter === "OVERDUE"` và `TaskCard.isOverdue`: loại cả `DONE` và `CANCELLED`. | Không áp dụng phép chia (đếm số lượng) |
| **Điểm bổ sung: All Projects** | `src/app/api/admin/projects/route.ts` (lines 81–93) | - `totalTasks = p.tasks.length`, `overdueTasks` chỉ loại `DONE`, `totalPoints` cộng tất cả. | - Tính `effectiveTasks = p.tasks.filter(t => t.status !== "CANCELLED")` cho `totalTasks`, `totalPoints`, `completionRate`; `overdueTasks` loại `DONE` & `CANCELLED`. | `totalTasks > 0 ? ... : 0` |

---

## 7. Chi tiết Thiết kế Frontend & State Management

### 7.1. `src/app/globals.css` — Sửa Specificity Light Theme cho Pill `Đã hủy`
Hiện tại ở `src/app/globals.css` dòng 894–899, rule `[data-theme="light"] .p-dropdown .p-dropdown-label` (specificity `0,3,0`) thắng rule `.p-dropdown-status .p-dropdown-label` ở dòng 938–942 (`0,2,0`), làm chữ trắng trên pill trạng thái bị ép về màu tối `#251C53`.  
**Bắt buộc sửa cả 2 lớp:**
1. Trong `src/app/globals.css` ngay sau dòng 945, bổ sung rule giữ màu chữ trắng khi `data-theme="light"`:

```css
[data-theme="light"] .p-dropdown-status .p-dropdown-label,
[data-theme="light"] .p-dropdown-status .p-dropdown-label.p-inputtext {
  color: #ffffff !important;
}
[data-theme="light"] .p-dropdown-status .p-dropdown-trigger {
  color: rgba(255, 255, 255, 0.85) !important;
}
```

2. Trong `TaskDialog` `valueTemplate`, bọc text & icon `Ban` trong `<span className="inline-flex items-center gap-1.5 font-bold text-white tracking-wide">`.

### 7.2. `src/components/board/task-dialog.tsx`
1. **Props mới (tùy chọn):** `canEdit?: boolean` (mặc định `true` để tương thích ngược; các màn hình truyền `canEdit={!isViewer(currentRole)}`). Khi `canEdit === false`, disable toàn bộ control chỉnh sửa, textarea `cancelReason`, `datetime-local`, nút `Now`/`X`, nút `Lưu thay đổi`, ẩn nút `Sửa lý do`, và hiển thị banner chế độ chỉ xem.
2. **State bổ sung:**
   - `startDateLocal: string` (khởi tạo bằng `isoToLocalDatetimeInput(task?.startedAt)` — chuẩn format `"YYYY-MM-DDTHH:mm"` theo giờ local trình duyệt, **tuyệt đối không** dùng `.toISOString().slice(0, 16)` gây lệch UTC+7).
   - `cancelReason: string` (khởi tạo `task?.cancelReason ?? ""`).
   - `cancelReasonError: string | null`.
   - `isEditingCancelReason: boolean`.
   - `autoFilledHint: boolean` (tự tắt sau 4 giây khi server vừa auto-fill `startedAt`).
3. **Cơ chế Sync State chống mất dữ liệu & nhận Auto-fill từ Server:**
   - Khi `task !== prevTask`:
     - Nếu `isDifferentTask` (`!prevTask || task.id !== prevTask.id`): reset toàn bộ state form sang giá trị của `task` mới, reset `cancelReasonError = null`, `isEditingCancelReason = false`, `autoFilledHint = false`.
     - Nếu `!isDifferentTask` (prop `task` cập nhật từ `onChanged()` hoặc SSE cho **cùng** task đang mở):
       - Chỉ sync `startDateLocal` từ `task.startedAt` khi `startDateLocal === isoToLocalDatetimeInput(prevTask?.startedAt)` (user không đang sửa dở ô này).
       - Chỉ sync `cancelReason` từ `task.cancelReason` khi `(cancelReason ?? "").trim() === (prevTask?.cancelReason ?? "").trim()`.
       - Chỉ sync `status` khi `status === prevTask?.status`.
   - Trong `handleSave()`:
     - Trước khi gọi API: nếu `status === "CANCELLED"`, trim `cancelReason`; nếu `< 3` hoặc `> 1000` ký tự → set `cancelReasonError`, cuộn container cột trái lên đầu + focus vào textarea, `return` (không gửi `PATCH`).
     - Chuyển `startDateLocal` sang ISO UTC (`startDateLocal ? new Date(startDateLocal).toISOString() : null`) trong payload `startedAt`, và truyền `cancelReason: status === "CANCELLED" ? cancelReason.trim() : undefined`.
     - Khi `res.ok`: đọc `const { task: updated } = await res.json();`:
       - Nếu `updated`: sync ngay `setStartDateLocal(isoToLocalDatetimeInput(updated.startedAt))`, `setCancelReason(updated.cancelReason ?? "")`, `setIsEditingCancelReason(false)`, `setCancelReasonError(null)`.
       - Nếu `!task.startedAt && updated?.startedAt && status === "IN_PROGRESS"` (server vừa auto-fill): bật `setAutoFilledHint(true)` kèm timer 4000ms.
       - Gọi `invalidateTaskRelatedCaches(projectId)` + `scheduleRefresh()` + `onChanged()`.
4. **Phím tắt `Ctrl+S` / `Ctrl+Enter` (`useEffect` dòng 373–405):**
   - **BẮT BUỘC** thêm `cancelReason`, `startDateLocal`, `canEdit` vào dependency array của `useEffect` (tránh lỗi stale closure khi bấm `Ctrl+S`).
5. **Logic `hasChanges` & `isOverdue` & UI blocks:**
   - `hasChanges`: thêm `startDateLocal !== originalStartDateLocal` và `(cancelReason ?? "").trim() !== (task.cancelReason ?? "").trim()`.
   - `isOverdue`: sửa thành `Boolean(dueDate && status !== "DONE" && status !== "CANCELLED" && new Date(dueDate) < new Date())`.
   - **Soft Warning `startedAt > dueDate`:** Kiểm tra `Boolean(startDateLocal && dueDate && startDateLocal.slice(0, 10) > dueDate)` → hiển thị hộp cảnh báo màu vàng `bg-amber-500/10 border-amber-500/35 text-amber-700`, **không** chặn nút `Lưu thay đổi`.
   - **Inline Cancel Reason Card & Banner Đã hủy / Chờ khôi phục:** Triển khai đúng đặc tả `UI-UX-task-lifecycle-updates.md` Mục 4.2 (quick chips gợi ý, bộ đếm `N / 1000`, `aria-invalid`, Banner hiển thị `cancelledAt` format `dd/MM/yyyy HH:mm`).

### 7.3. `src/components/board/new-task-dialog.tsx`
- Dropdown `Trạng thái` dùng `BOARD_COLUMN_STATUSES` (5 trạng thái làm việc).
- Thêm state `startDateLocal` (mặc định `""`) và `dueDate` (mặc định `""`).
- Bổ sung hàng 2 cột dưới nhóm `Người phụ trách / Sprint`: `Ngày bắt đầu thực hiện` (`datetime-local` + nút `Now` + nút `X`) và `Hạn chót hoàn thành` (`date` + nút `X`), kèm ghi chú nhỏ khi `status === "IN_PROGRESS"` & `startDateLocal === ""` và Soft Warning khi `startDateLocal > dueDate`.
- Gửi `startedAt: startDateLocal ? new Date(startDateLocal).toISOString() : undefined` và `dueDate: dueDate || undefined`; sau khi tạo thành công gọi `invalidateTaskRelatedCaches(projectId)`.

### 7.4. `src/app/board/board-view.tsx` & `src/components/board/task-card.tsx`
- **Khởi tạo 5 cột:** Dùng `BOARD_COLUMN_STATUSES` cho `tasksByStatus`, `handleDragOver`, `handleDragEnd`, mobile switcher và cột Board.
- **Bộ lọc `Đã hủy` & Phím tắt `Alt+H`:**
  - Dropdown `Trạng thái` dùng `TASK_STATUSES` (6 trạng thái).
  - Thêm Chip button `Đã hủy (N)` (`Alt+H`) trên desktop toolbar và trong Mobile Filter Bottom Sheet.
  - Khi `statusFilter === "CANCELLED"`: thay thế viewport 5 cột Kanban bằng **Bảng Lưu trữ Công việc Đã Hủy** tuân thủ Rule R14 (Desktop `table-fixed` với cột Auto Size `*`, căn giữa dọc, mobile card stack, empty state có CTA quay lại Board 5 cột).
- **Kéo thả sang `IN_PROGRESS` (`handleDragEnd`):**
  - Chỉ optimistic update `status` & `position`; **CẤM bịa `startedAt` ở client**.
  - Khi `PATCH` trả về `{ task: serverTask }`: gọi `setData(...)` ghi đè đúng `serverTask` vào `prev.tasks`, gọi `invalidateTaskRelatedCaches(task.projectId, { keepKey: boardApiUrl })`; nếu `!task.startedAt && serverTask?.startedAt && newStatus === "IN_PROGRESS"` → hiển thị toast nhẹ 3 giây góc dưới-phải.
- **`TaskCard` (`task-card.tsx`):** Sửa `isOverdue` loại trừ `task.status === "CANCELLED"`; bổ sung `startedAt`, `cancelledAt`, `cancelReason` vào hàm so sánh `memo`.

### 7.5. `src/lib/tab-cache.ts` — Invalidation Helper Dùng chung
Bổ sung hàm helper export tại `src/lib/tab-cache.ts`:

```typescript
export function invalidateTaskRelatedCaches(
  projectId?: string,
  options?: { keepKey?: string }
): void {
  const keysToKeep = options?.keepKey;
  const matchAndDelete = (prefixOrRegex: string | RegExp) => {
    for (const k of Array.from(tabCache.keys())) {
      if (k === keysToKeep) continue;
      const matched =
        typeof prefixOrRegex === "string"
          ? k.startsWith(prefixOrRegex)
          : prefixOrRegex.test(k);
      if (matched) tabCache.delete(k);
    }
  };

  matchAndDelete("/api/my-work");
  matchAndDelete("/api/me/stats");
  matchAndDelete("/api/board");
  matchAndDelete("kztek_all_projects_cache");
  if (projectId) {
    matchAndDelete(`/api/projects/${projectId}/dashboard`);
    matchAndDelete(`/api/projects/${projectId}/reports`);
    matchAndDelete(`/api/projects/${projectId}/tasks`);
  } else {
    matchAndDelete(/^\/api\/projects\/[^/]+\/(dashboard|reports|tasks)/);
  }
}
```

---

## 8. Rủi ro Kỹ thuật & Biện pháp Kiểm soát

| Mã | Rủi ro | Mức ảnh hưởng | Biện pháp kỹ thuật kiểm soát trong Code |
|---|---|---|---|
| **R-01** | Lệch timezone khi nhập `<input type="datetime-local">` (`YYYY-MM-DDTHH:mm` không có offset) | Cao | Client luôn parse/format theo local browser và convert sang `.toISOString()` UTC trước khi gửi API; backend test cả input ISO UTC lẫn `YYYY-MM-DD`. |
| **R-02** | Stale closure trong `TaskDialog` khi bấm `Ctrl+S` hoặc prop `task` re-fetch ghi đè dữ liệu | Cao | Đưa `cancelReason`, `startDateLocal`, `canEdit` vào `useEffect` deps; sync form có điều kiện dựa trên `prevTask` và sync trực tiếp từ `PATCH` response. |
| **R-03** | Lỗi chia cho 0 (`NaN`/`Infinity`) khi tất cả task trong dự án/Sprint đều `CANCELLED` | Trung bình | Mọi công thức phần trăm ở 6 cụm đều ép điều kiện `denominator > 0 ? ... : 0`. |
| **R-04** | Quick-status `<select>` trên `SprintDetailDialog` hoặc `MyWorkView` kích hoạt chuyển sang `CANCELLED` thiếu lý do | Trung bình | Tách `BOARD_COLUMN_STATUSES` cho các dropdown đổi nhanh không có form lý do; vô hiệu hóa quick-toggle trên task `CANCELLED`. |
| **R-05** | CSS `[data-theme="light"] .p-dropdown-label` đè màu chữ trắng trên pill `Đã hủy` | Trung bình | Khóa specificity trong `globals.css` + bọc `text-white` trực tiếp trong `valueTemplate`. |

---

## 9. Task Breakdown & Checklist Chi tiết cho Senior Developer (Bước 2.1)

> **Tham chiếu Tracking Board:** Kế hoạch `SPRINT-2026-12-W1` giao trọn gói cho **1 Senior Developer** (~1.50 ngày công, đối chiếu `TSK-02` → `TSK-08`).

| Thứ tự | Task ID | Nhóm công việc | Danh sách File tác động & Kiểm tra bắt buộc |
|---|---|---|---|
| **1** | `TSK-02` | **Schema, Constants & Types** | - `prisma/schema.prisma`: thêm `startedAt`, `cancelledAt`, `cancelReason` (nullable) vào `Task`.<br>- Chạy `npx prisma db push` + `npx prisma generate` + tạo SQL migration script an toàn.<br>- `src/lib/constants.ts`: thêm `BOARD_COLUMN_STATUSES`, `TASK_STATUSES` (có `CANCELLED`), `OPEN_STATUSES`, cập nhật `STATUSES` & `statusMeta`.<br>- `src/lib/types.ts`: cập nhật `TaskDto` (`startedAt`, `cancelledAt`, `cancelReason`) và `ProjectDashboardData["summary"]` (`cancelledTasks?`). |
| **2** | `TSK-03` | **Shared Domain Helper & 3 API Routes** | - Tạo `src/lib/task-lifecycle.ts` (`resolveTaskLifecycleTransition`, `parseOptionalDateInput`, `CANCEL_REASON_MIN_LENGTH = 3`, `CANCEL_REASON_MAX_LENGTH = 1000`).<br>- Cập nhật `src/lib/task-activity.ts`: mở rộng `TASK_UPDATE_SCHEMA`, tích hợp helper vào `executeTaskPatch`, bổ sung `Activity` log cho hủy/khôi phục/`startedAt`.<br>- Xác minh `src/app/api/tasks/[taskId]/route.ts` & `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts` trả mã `400`/`403` chuẩn.<br>- Cập nhật `src/app/api/projects/[projectId]/tasks/route.ts` (`POST`): dùng cùng `resolveTaskLifecycleTransition` (`mode: "CREATE"`), nhận `startedAt`/`startDate`/`cancelReason`, dùng `requireUser(req)`.<br>- Cập nhật `convert/route.ts` & `notion/import/route.ts` dùng cùng helper khi tạo task.<br>- Cập nhật `src/lib/notification-queue.ts` & `src/lib/mail.ts` hiển thị tên trạng thái tiếng Việt (`statusMeta`). |
| **3** | `TSK-04` | **Cập nhật 6 cụm Overdue / KPI + `admin/projects`** | - `src/app/api/projects/[projectId]/dashboard/route.ts` (8 chỗ query/tính toán theo Mục 6).<br>- `src/app/api/projects/[projectId]/reports/route.ts` (`effectiveTasks`, `burndown`, `velocity`, `accountReports`, `summary`).<br>- `src/app/api/my-work/route.ts` (loại `CANCELLED` khỏi vòng `else`).<br>- `src/app/api/me/stats/route.ts` (`activeScoped`, `projectDist`, `statusDist`).<br>- `src/app/api/admin/projects/route.ts` (metrics All Projects loại `CANCELLED`). |
| **4** | `TSK-05` | **`TaskDialog`, `NewTaskDialog` & `globals.css`** | - `src/app/globals.css`: sửa specificity Light Theme cho `.p-dropdown-status`.<br>- `src/components/board/task-dialog.tsx`: `canEdit` prop (`VIEWER`), pill `Đã hủy` (`text-white`), Inline Cancel Reason Card + Banner Đã hủy/Khôi phục, `datetime-local` (`startedAt`) + `Now`/`X` + Soft Warning + badge `"Tự động ghi nhận"`, sync `startDateLocal` & `cancelReason` từ `PATCH` response & `prevTask`, thêm deps vào `Ctrl+S` `useEffect`, fix `isOverdue`.<br>- `src/components/board/new-task-dialog.tsx`: thêm `startedAt` (`datetime-local` + `Now`/`X`) & `dueDate` (`date` + `X`), gợi ý auto-fill khi `IN_PROGRESS`, `BOARD_COLUMN_STATUSES`. |
| **5** | `TSK-06` | **`BoardView` & `TaskCard`** | - `src/app/board/board-view.tsx`: 5 cột `BOARD_COLUMN_STATUSES`, ẩn `CANCELLED` mặc định, chip `Đã hủy (N)` (`Alt+H`), bảng Auto Size `*` (Rule R14), fix `timeFilter === "OVERDUE"`, cập nhật `handleDragEnd` lấy `task` từ `PATCH` response (cấm bịa `startedAt` client) + toast 3s.<br>- `src/components/board/task-card.tsx`: fix `isOverdue` loại `CANCELLED`, cập nhật `memo` comparator. |
| **6** | `TSK-07` | **`MyWorkView`, `Reports`, `Sprints`, `Dashboard` & SWR Cache** | - `src/lib/tab-cache.ts`: thêm `invalidateTaskRelatedCaches`.<br>- `src/app/my-work/my-work-view.tsx`: fix `activeStats`, ẩn mặc định `CANCELLED`, chip lọc `Đã hủy (N)`, disable quick-toggle thành icon `Ban`, sync response `PATCH` trong `toggleTaskStatus`, fix `TaskItemRow`.<br>- `src/app/projects/[projectId]/reports/page.tsx`: đổi `STATUS_COLORS.BACKLOG` sang `#94a3b8`, thêm `CANCELLED: "#64748b"`, guard chia 0.<br>- `src/app/projects/[projectId]/sprints/page.tsx` & `src/components/sprint/sprint-detail-dialog.tsx`: `effectiveTasks` trong `sprintStats`/`stats`, ẩn `CANCELLED` khỏi `backlogTasks`, tab `Đã hủy`, fix `isOverdue`, dùng `BOARD_COLUMN_STATUSES` cho quick-select.<br>- `src/app/projects/[projectId]/dashboard/page.tsx`: hiển thị thêm chú thích `đã hủy` (nếu > 0) và truyền/kiểm tra `statusDistribution`. |
| **7** | `TSK-08` | **Kiểm chứng & Tài liệu hóa** | - Viết unit test cho `resolveTaskLifecycleTransition` (phủ đủ `EC-01`..`EC-11`, `US-01`..`US-04`) và chạy kiểm tra `npx tsc --noEmit`, `npm run lint`, `npm run build` / `/verify-pr` (100% PASS).<br>- Cập nhật `code-graph/CODE-GRAPH.md` + xuất `CODE-GRAPH.pdf` (Rule R3). |

---

## 10. Code Review & Security Checklist (Cổng Bước 2.2)

- [x] **AC Coverage:** Đạt 100% `US-01` → `US-05` và `EC-01` → `EC-11`.
- [x] **Single Source of Truth:** Cả 3 API routes (`PATCH /tasks/[taskId]`, `PATCH /projects/[id]/tasks/[taskId]`, `POST /projects/[id]/tasks`) đều gọi chung `resolveTaskLifecycleTransition` trong `src/lib/task-lifecycle.ts`.
- [x] **Security & Authorization (`security-audit-stride`):**
  - Tài khoản `VIEWER` bị chặn `403` khi hủy/khôi phục task hoặc sửa `startedAt` ở cả API (`requireProjectTaskAccess` / `checkUserPermission`) lẫn UI (`canEdit` trên `TaskDialog`, `isReadOnlyTask` trên `BoardView`).
  - Không có lỗ hổng XSS khi hiển thị `cancelReason` (React escape tự động, không dùng `dangerouslySetInnerHTML`).
  - Validation `cancelReason` (3–1000 ký tự sau `.trim()`) và parse ngày hợp lệ thực thi chặt ở server (`resolveTaskLifecycleTransition`, `parseOptionalDateInput`, `TASK_UPDATE_SCHEMA`).
  - Không có IDOR cross-project trên `PATCH`/`POST` (`prisma.task.findFirst({ where: { id: taskId, projectId } })`).
  - Đã fix A07 Auth Failure trong `POST /api/projects/[projectId]/tasks`: chuyển `requireUser(req)` trong `try/catch` sang `requireAuthUser(req)` để trả chuẩn `401` JSON thay vì `500` khi chưa đăng nhập.
- [x] **KPI & Chia 0:** Đủ 6 cụm (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) + `admin/projects` loại trừ `CANCELLED` và không sinh `NaN` khi mẫu số = 0.
- [x] **UX/CSS/Cache:** Pill `Đã hủy` chữ trắng trên Light Theme, `Reports` `BACKLOG = #94a3b8`, kéo thả Kanban không tự bịa `startedAt` client, SWR invalidation phủ đủ các tab (`invalidateTaskRelatedCaches`).
- [x] **Migration Safety:** Tất cả cột DB mới đều nullable, có snapshot/backup trước migrate trên Staging & Production.

### Kết quả Security Audit (`security-audit-stride`) — Bước 2.2 (2026-12-01)
- **OWASP Top 10 (9/10 Pass, 1 N-A):**
  - A01 Broken Access Control: **PASS** (`requireProjectTaskAccess` chặn `VIEWER` 403 + chống IDOR cross-project; `checkUserPermission` chặn `VIEWER` tạo task).
  - A02 Cryptographic Failures: **PASS** (không lưu secret/PII plaintext mới).
  - A03 Injection: **PASS** (Prisma parameterized queries; migration SQL tĩnh `ADD COLUMN IF NOT EXISTS`; React JSX auto-escape `cancelReason`).
  - A04 Insecure Design: **PASS** (logic `CANCELLED`/`startedAt` tập trung 1 nguồn sự thật tại `resolveTaskLifecycleTransition`).
  - A05 Security Misconfiguration: **PASS** (không mở CORS/debug mới).
  - A06 Vulnerable Components: **N-A** (không thêm dependency mới).
  - A07 Auth Failures: **PASS** (sau khi sửa `POST /api/projects/[projectId]/tasks` dùng `requireAuthUser(req)` trả `401` thay vì `500` khi thiếu session).
  - A08 Data Integrity Failures: **PASS** (Zod schema + `parseOptionalDateInput` + `validateCancelReason` kiểm soát chặt server-side).
  - A09 Logging Failures: **PASS** (`Activity` log ghi đầy đủ actor/hành động hủy/khôi phục/`startedAt`, không log secret).
  - A10 SSRF: **N-A** (không phát sinh outbound request mới).
- **STRIDE (Áp dụng cho luồng `CANCELLED` & `startedAt`):**
  - Spoofing: **PASS** (`requireAuthUser` xác thực JWT/Cookie + `tokenVersion`).
  - Tampering: **PASS** (server-side validation 3–1000 ký tự, `VIEWER` không thể sửa `startedAt`/`cancelReason`).
  - Repudiation: **PASS** (`Activity` table ghi nhận đầy đủ `actorId`, timestamp, lý do hủy, thay đổi `startedAt`).
  - Information Disclosure: **PASS** (lỗi trả message chuẩn tiếng Việt, không lộ stacktrace ra client).
  - Denial of Service: **PASS** (giới hạn `cancelReason` ≤ 1000 ký tự ở domain helper, Zod ≤ 2000).
  - Elevation of Privilege: **PASS** (`VIEWER` bị chặn 403 ở cả `PATCH` và `POST`).
- **Quyết định:** ✅ **Đủ điều kiện merge / chuyển tiếp Bước 3.1 (UX-UI Reflection)** (Two-Eyes Principle — Tech Lead L3).
