# RESOURCE-task-lifecycle-updates: Đánh giá Nguồn lực, Ưu tiên & Phân bổ Thực thi

> **Plan liên quan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`  
> **Workflow:** `WF-FEATURE` | **Ngày duyệt:** 2026-12-01  
> **Nguồn đầu vào:** [AC-task-lifecycle-updates.md](../specs/AC-task-lifecycle-updates.md) | [UI-UX-task-lifecycle-updates.md](../design/UI-UX-task-lifecycle-updates.md) | `prisma/schema.prisma`

---

## 1. Tóm tắt Phạm vi cần Thực thi (Phase 1.6 – Phase 3)

1. **DB & Prisma (`prisma/schema.prisma`):** Mở rộng `Task` thêm các trường nullable (`cancelReason`, `cancelledAt`, `startDate`/`startedAt`); giữ nguyên cột `status` kiểu `String` để nhận thêm giá trị `"CANCELLED"`.
2. **Backend API & Business Logic:**
   - Hợp nhất helper validate `cancelReason` (bắt buộc 3–1000 ký tự sau `.trim()` khi đích là `CANCELLED`, xóa `completedAt`, ghi `cancelledAt`; khôi phục thì xóa `cancelReason`/`cancelledAt` nhưng giữ `Activity`) và auto-fill `startDate`/`startedAt` (chỉ tự điền `now()` khi sang `IN_PROGRESS` mà DB đang `null` và user không chủ động xóa/nhập tay) cho cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]`, và `POST /api/projects/[projectId]/tasks`.
   - Cập nhật đồng bộ 6 cụm công thức Overdue, Urgent & KPI loại trừ `CANCELLED` trên: `/api/projects/[projectId]/dashboard`, `/api/projects/[projectId]/reports`, `/api/my-work`, `/api/me/stats`, `/projects/[projectId]/sprints`, và bộ lọc `/board`.
3. **Frontend UI & SWR Cache:**
   - `TaskDialog` & `NewTaskDialog`: dropdown `Đã hủy` (`#64748b`, `text-white` trong `valueTemplate`), Inline Cancel Reason Card + Banner Đã hủy, `<Input type="datetime-local" />` + nút `Now`/`X` + Soft Warning `startDate > dueDate` + badge `"Tự động ghi nhận"`.
   - `BoardView`: mặc định 5 cột (`BOARD_COLUMN_STATUSES`), nút Chip `Đã hủy (N)` (`Alt+H`), Bảng Auto Size `*` (Rule R14), sync object `task` từ response `PATCH` khi kéo thả sang `IN_PROGRESS`.
   - `MyWorkView`, `Reports` (đổi `STATUS_COLORS.BACKLOG` về `#94a3b8`), `Dashboard`, `SprintDetailDialog`, invalidate SWR cache & SSE `TASK_CHANGED`.

---

## 2. Đánh giá Effort (Phase 1.6 – Phase 3)

| Giai đoạn / Bước | Phụ trách | Effort ước lượng | Nội dung chính |
|---|---|---|---|
| **1.5** Sprint Plan | Project Manager | 0.25 ngày | Chốt timeline sprint, task board theo dõi |
| **1.6** Technical Design | Tech Lead | 0.50 ngày | Chốt tên field Prisma (`startedAt` vs `startDate`), helper dùng chung, hợp đồng API, công thức KPI & kế hoạch migration |
| **2.1** Implementation | Senior Developer | 1.50 ngày | Prisma migration, shared validation/auto-fill helper, 6 cụm KPI/Overdue, UI (`TaskDialog`, `NewTaskDialog`, `BoardView`, `MyWorkView`, `Reports`, `Dashboard`, `Sprints`), SWR/SSE, `/verify-pr` & `CODE-GRAPH` |
| **2.2** Review & Security | Tech Lead | 0.50 ngày | Code review PR + chạy `security-audit-stride` (schema, auth `VIEWER`, input validation) |
| **3.1** UX-UI Reflection | UX-UI Reflection | 0.50 ngày | Chạy app thật, chụp ảnh đối chiếu 4 trục R1–R4 & R14, sửa nếu có phát hiện |
| **3.2–3.3** QA Test & Sign-off | QA Engineer + QA Lead | 0.75 ngày | Kiểm thử trên app thật toàn bộ US-01..US-05, Edge Cases EC-01..EC-11, regression & Sign-off |
| **3.4–3.5** Staging & Prod Deploy | DevOps Engineer + DevOps Lead | 0.50 ngày | Chạy migration PostgreSQL an toàn trên staging/prod, smoke test & monitor |
| **Tổng cộng** | **Toàn team** | **~4.50 ngày công** | **Đóng gói gọn trong 1 Sprint ngắn (~1 tuần làm việc)** |

---

## 3. Team được giao & Phân bổ Thực thi

| Role | Người / Agent | Tỉ lệ tham gia | Vai trò trong Scope |
|---|---|---|---|
| **Engineering Manager** | `engineering-manager` | Oversight | Chốt priority P1, phê duyệt phân bổ & giám sát risk |
| **Project Manager** | `project-manager` | 20% | Lập Sprint Plan & theo dõi tiến độ Bước 1.5 |
| **Tech Lead** | `tech-lead` | 40% | Thiết kế kỹ thuật (1.6) + Code Review & `security-audit-stride` (2.2) |
| **Senior Developer** | `senior-developer` | 100% | Thực thi trọn gói Backend + Migration + Frontend + `/verify-pr` + `CODE-GRAPH` (2.1) |
| **Junior Developer** | — | 0% (Không tách) | Không tách task để tránh phân mảnh state `TaskDialog` & helper API |
| **UX-UI Reflection** | `ux-ui-reflection` | 50% | Phản biện trực quan trên app thật (3.1) |
| **QA Engineer & QA Lead** | `qa-engineer` / `qa-lead` | 60% | Test app thật (3.2) & Quality Sign-off (3.3) |
| **DevOps Engineer & Lead** | `devops-engineer` / `devops-lead` | 30% | Migration DB an toàn & deploy Staging/Production (3.4–3.5) |

### Giao việc chính thức cho Tech Lead (qua chain Bước 1.6)
```text
[TASK] Priority: P1
Đến: @tech-lead (chuyển tiếp sang @senior-developer ở Bước 2.1)
Mục tiêu: Hoàn thiện TDD (1.6) và triển khai trọn gói tính năng Trạng thái "Hủy" (CANCELLED) + Ngày bắt đầu thực hiện (startDate/startedAt).
Scope: Prisma schema migration + shared API validation/auto-fill helper + đồng bộ 6 cụm KPI/Overdue + UI (TaskDialog, NewTaskDialog, BoardView, MyWorkView, Reports, Dashboard, Sprints) + SWR/SSE.
Deadline: Trong Sprint hiện tại (~2.0 ngày công cho Design + Code).
Definition of Done: TDD chốt tên field & API contract; code pass `/verify-pr`; `CODE-GRAPH.md`/`.pdf` cập nhật; pass `security-audit-stride`, UX-UI Reflection & QA Sign-off.
Phụ thuộc: AC (`docs/specs/AC-task-lifecycle-updates.md`) & UI/UX Spec (`docs/design/UI-UX-task-lifecycle-updates.md`).
Báo cáo: Daily qua PLAN-MASTER.md & Step Handoff Payload.
```

---

## 4. Quyết định Ưu tiên & Không Escalate CTO

- **Priority: P1 (High)**
  - **Lý do ưu tiên:** Dữ liệu KPI/Overdue hiện bị sai lệch khi có task dừng giữa chừng (không có trạng thái `Đã hủy` nên bị tính quá hạn oan hoặc đẩy sai tỷ lệ hoàn thành), đồng thời thiếu mốc `startDate`/`startedAt` làm mất khả năng đo thời gian thực hiện thực tế. Gộp 2 nhóm nâng cấp trong 1 đợt phát hành giúp tránh chạy migration DB và sửa `TaskDialog` / API `/tasks` 2 lần liên tiếp.
- **Quyết định Escalate CTO: KHÔNG CẦN ESCALATE**
  - **Lý do:** Kiểm tra `prisma/schema.prisma` xác nhận model `Task` dùng `status String` (không phải PostgreSQL `enum`), các cột mới (`cancelReason`, `cancelledAt`, `startDate`/`startedAt`) đều là cột nullable bổ sung (`ADD COLUMN ... NULL`). Thay đổi nằm hoàn toàn trong kiến trúc Next.js App Router + Prisma PostgreSQL + SWR + SSE hiện hành, không đổi tech stack, không thay đổi kiến trúc phân quyền cốt lõi, không phát sinh chi phí hạ tầng.

---

## 5. Ma trận Rủi ro Kỹ thuật / Nghiệp vụ & Phương án Giảm thiểu

| Mã | Rủi ro | Mức độ | Phương án giảm thiểu bắt buộc |
|---|---|---|---|
| **RSK-01** | **Migration PostgreSQL Production & Dữ liệu cũ (`NULL`):** Sai kiểu cột hoặc khóa bảng khi migrate, hoặc dữ liệu cũ có `startDate = null`, `cancelReason = null` gây lỗi runtime/UI. | Trung bình | Toàn bộ cột mới bắt buộc nullable (`DateTime?`, `String? @db.Text`); không dùng Postgres `ENUM` (giữ `status String`); không backfill dữ liệu cũ; chạy `prisma migrate deploy` kiểm chứng trước trên Staging (Bước 3.4) kèm snapshot backup DB. |
| **RSK-02** | **Lệch logic giữa 2 endpoint `PATCH` và `POST`:** Hệ thống có 2 route `PATCH /api/tasks/[taskId]` và `PATCH /api/projects/[projectId]/tasks/[taskId]` cùng `POST /api/projects/[projectId]/tasks`; sửa thiếu 1 route sẽ gây lọt task `CANCELLED` không có lý do hoặc sai auto-fill `startDate`. | Cao | Tech Lead (1.6) thiết kế **1 shared domain helper duy nhất** (ví dụ `src/lib/task-lifecycle.ts`) xử lý validate `cancelReason`, `cancelledAt`/`completedAt` và rule auto-fill/xóa trống `startDate`; bắt buộc cả 3 route gọi chung helper này (EC-10, EC-11). |
| **RSK-03** | **Lệch số liệu & chia cho 0 trên 6 màn hình Báo cáo / KPI:** Bỏ sót điều kiện loại trừ `CANCELLED` ở 1 trong các endpoint (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) dẫn đến sai số chéo giữa các màn hình hoặc `NaN` khi tất cả task đều `CANCELLED`. | Cao | Đối chiếu 1-1 với **Ma trận công thức Mục 5** trong `AC-task-lifecycle-updates.md`; quy chuẩn `OPEN_STATUSES` tách khỏi `CANCELLED`; chặn chia 0 trả về `0`/`null` và kiểm thử chéo ở Bước 3.2. |
| **RSK-04** | **Stale SWR Cache, SSE & State `TaskDialog` sau auto-fill:** Optimistic update trên `/board` hoặc guard `if (task && isDifferentTask)` trong `task-dialog.tsx` làm UI không hiển thị `startDate` vừa được server auto-fill hoặc số liệu tab khác không cập nhật. | Cao | Không tự bịa timestamp ở client khi kéo thả sang `IN_PROGRESS` — luôn cập nhật state từ response `PATCH`; sync `startDateLocal` khi `task` prop cập nhật giá trị từ server; invalidate toàn bộ SWR keys liên quan + phát SSE `TASK_CHANGED`. |
| **RSK-05** | **Xung đột CSS Light Theme & màu biểu đồ Reports:** Rule `[data-theme="light"] .p-dropdown .p-dropdown-label` ép chữ tối làm mờ nhãn `Đã hủy`, và `reports/page.tsx` đang dùng `#64748b` cho `BACKLOG`. | Trung bình | Tuân thủ chặt watch-out Bước 1.3: bọc label pill trong `<span className="text-white ...">`, đổi `STATUS_COLORS.BACKLOG` sang `#94a3b8`, và kiểm tra trực quan ở Bước 3.1 (UX-UI Reflection). |

---

## 6. Approve bởi

- **Engineering Manager (L2):** Đã phê duyệt phương án phân bổ & Priority P1 — `2026-12-01`
