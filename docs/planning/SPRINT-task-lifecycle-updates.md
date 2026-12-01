# SPRINT-task-lifecycle-updates: Kế hoạch Sprint, Timeline, Milestones & Tracking Board

> **Sprint ID:** `SPRINT-2026-12-W1` (1 Sprint ngắn — 5 ngày làm việc)  
> **Plan liên quan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`  
> **Workflow:** `WF-FEATURE` | **Priority:** `P1 (High)` | **Trạng thái:** Chốt kế hoạch  
> **Nguồn đầu vào:** [RESOURCE-task-lifecycle-updates.md](./RESOURCE-task-lifecycle-updates.md) | [AC-task-lifecycle-updates.md](../specs/AC-task-lifecycle-updates.md) | [UI-UX-task-lifecycle-updates.md](../design/UI-UX-task-lifecycle-updates.md)

---

## 1. Thông tin chung Sprint

| Thuộc tính | Giá trị chốt |
|---|---|
| **Tên Sprint** | `SPRINT-2026-12-W1` — Cập nhật vòng đời công việc (`CANCELLED` & `startDate`/`startedAt`) |
| **Thời gian dự kiến** | `2026-12-01` → `2026-12-05` (5 ngày làm việc) |
| **Tổng Effort đã duyệt** | **~4.50 ngày công** (Phase 1.5: 0.25d; Phase 1.6–Phase 3 còn lại: **4.25 ngày công**) |
| **Mức độ ưu tiên** | **P1 (High)** — Gộp 2 tính năng trong 1 đợt phát hành & 1 lần migration DB |
| **Kiến trúc & Escalation** | Giữ nguyên kiến trúc Next.js App Router + Prisma PostgreSQL + SWR + SSE; **không escalate CTO** |
| **Mô hình thực thi Code** | **Single-Owner Coding** — Giao trọn gói Bước 2.1 cho **Senior Developer** (không tách Junior Dev) |

### Sprint Goal
Hoàn thiện Thiết kế kỹ thuật (TDD), triển khai đồng bộ trạng thái **Đã hủy (`CANCELLED`)** (bắt buộc lý do 3–1000 ký tự, ẩn mặc định trên Kanban + bộ lọc xem lại, loại trừ khỏi Overdue/KPI trên đủ 6 cụm màn hình) và **Ngày bắt đầu thực hiện (`startDate`/`startedAt`)** (nhập tay + tự động điền khi sang `IN_PROGRESS` không ghi đè), vượt qua Review/Security, UX-UI Reflection, QA Real-App Testing và phát hành an toàn lên Staging & Production.

### Nhân sự & Phân bổ
| Vai trò | Agent phụ trách | Khối lượng phân bổ | Bước phụ trách |
|---|---|---|---|
| **Engineering Manager** | `engineering-manager` | Oversight | Giám sát rủi ro, xử lý escalate |
| **Project Manager** | `project-manager` | 0.25 ngày (20%) | Bước 1.5 — Lập Sprint Plan & theo dõi tracking board |
| **Tech Lead** | `tech-lead` | 1.00 ngày (40%) | Bước 1.6 — TDD (0.50d) & Bước 2.2 — Review + `security-audit-stride` (0.50d) |
| **Senior Developer** | `senior-developer` | 1.50 ngày (100%) | Bước 2.1 — Triển khai trọn gói Backend, DB, UI, `/verify-pr`, `CODE-GRAPH` |
| **UX-UI Reflection** | `ux-ui-reflection` | 0.50 ngày (50%) | Bước 3.1 — Chạy app thật, phản biện 4 trục R1–R4 & Rule R14 |
| **QA Engineer & QA Lead** | `qa-engineer` / `qa-lead` | 0.75 ngày (60%) | Bước 3.2 — Test app thật (0.50d) & Bước 3.3 — QA Sign-off (0.25d) |
| **DevOps Engineer & Lead** | `devops-engineer` / `devops-lead` | 0.50 ngày (30%) | Bước 3.4 — Staging (0.25d) & Bước 3.5 — Production Deploy (0.25d) |

---

## 2. Timeline & Milestones (Phase 1.6 – Phase 3)

| Milestone | Bước Plan | Thời gian dự kiến | Effort | Phụ trách | Mục tiêu & Sản phẩm đầu ra |
|---|---|---|---|---|---|
| **M1: Technical Design Lock** | **1.6** | Ngày 1 (Chiều `2026-12-01`) | 0.50d | Tech Lead | Chốt tên field Prisma (`startedAt`/`startDate`), 1 shared helper backend duy nhất cho 3 route, API contract, ma trận 6 cụm KPI/Overdue, kế hoạch migration nullable & SWR/SSE. Xuất `docs/tech/TDD-task-lifecycle-updates.md` (+ `.docx`/`.pdf`). |
| **M2: Feature Implementation** | **2.1** | Ngày 2 – Ngày 3 trưa (`2026-12-02` → `12-03`) | 1.50d | Senior Developer | Triển khai Prisma migration, shared helper + 3 route API, 6 cụm KPI/Overdue, toàn bộ UI (`TaskDialog`, `NewTaskDialog`, `BoardView`, `MyWorkView`, `Reports`, `Dashboard`, `Sprints`), SWR/SSE, chạy `/verify-pr` và cập nhật `CODE-GRAPH.md`/`.pdf`. |
| **M3: Review & Security Gate** | **2.2** | Ngày 3 chiều (`2026-12-03`) | 0.50d | Tech Lead | Two-Eyes Code Review PR + chạy `security-audit-stride` (schema migration, validation `cancelReason`/`startDate`, phân quyền `VIEWER`), quyết định merge. |
| **M4: UX-UI Reflection Gate** | **3.1** | Ngày 4 sáng (`2026-12-04`) | 0.50d | UX-UI Reflection | Chạy app thật, chụp ảnh đối chiếu 4 trục R1–R4 & R14 (Light Theme pill `#64748b`, `Reports` `BACKLOG = #94a3b8`, Bảng Auto Size `*`, center vertical, phím tắt `Alt+H`), loop sửa nếu có sai lệch. |
| **M5: QA Real-App & Sign-off** | **3.2 – 3.3** | Ngày 4 chiều – Ngày 5 sáng (`2026-12-04` → `12-05`) | 0.75d | QA Engineer + QA Lead | Thực thi full test plan trên app thật (US-01..US-05, EC-01..EC-11, chia cho 0, regression), QA Lead kiểm tra 0 bug P0/P1 và ký Sign-off. |
| **M6: Staging & Prod Release** | **3.4 – 3.5** | Ngày 5 chiều (`2026-12-05`) | 0.50d | DevOps Engineer + Lead | Snapshot DB + chạy `prisma migrate deploy` & smoke test trên Staging (3.4); snapshot DB Production + migrate + deploy Production & monitor sau phát hành (3.5). |

---

## 3. Tiêu chí Hoàn thành Từng Milestone (Exit Criteria)

| Milestone | Tiêu chí hoàn thành bắt buộc (Exit Criteria) |
|---|---|
| **M1 (Bước 1.6)** | 1. `docs/tech/TDD-task-lifecycle-updates.md` đã tạo và xuất `.docx`/`.pdf` theo Rule R1.<br>2. Chốt dứt điểm tên cột DB (`startedAt` hoặc `startDate`) đồng bộ schema, API và TypeScript types.<br>3. Thiết kế xong **1 shared domain helper duy nhất** dùng chung cho cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]` và `POST /api/projects/[projectId]/tasks`.<br>4. Ma trận công thức loại trừ `CANCELLED` và chặn chia cho `0` phủ đủ 6 cụm: `dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`.<br>5. Rõ kế hoạch sync state `TaskDialog` & invalidation SWR/SSE. |
| **M2 (Bước 2.1)** | 1. Prisma schema + migration chạy sạch trên local dev; toàn bộ cột mới là nullable (`DateTime?`, `String?`).<br>2. Cả 3 API routes gọi chung 1 shared helper; test API trả `400` khi thiếu/sai `cancelReason` và `403` cho `VIEWER`.<br>3. Đủ 6 cụm KPI/Overdue loại trừ `CANCELLED` và trả `0`/`null` an toàn khi mẫu số = 0 (không `NaN`).<br>4. UI hoàn thiện đúng spec 1.3; kéo thả sang `IN_PROGRESS` lấy `startDate` từ response `PATCH` (không tự bịa timestamp phía client).<br>5. Đính kèm báo cáo `/verify-pr` toàn `PASS` và cập nhật `code-graph/CODE-GRAPH.md` + `CODE-GRAPH.pdf`. |
| **M3 (Bước 2.2)** | 1. Tech Lead hoàn tất code review, không còn blocking comment.<br>2. Skill `security-audit-stride` đạt **PASS** (0 finding Critical/High về DB migration, authorization `VIEWER`, input validation `3–1000` ký tự, XSS/injection).<br>3. PR được merge sạch vào nhánh tích hợp/staging. |
| **M4 (Bước 3.1)** | 1. Có bộ screenshot chụp từ app chạy thật cho tất cả màn hình thay đổi.<br>2. Báo cáo UX-UI Reflection đạt 4 trục R1–R4 và Rule R14 (mọi nút/badge căn giữa dọc, bảng lưu trữ Auto Size `*`, phím tắt `Alt+H` & `Ctrl+S` hoạt động).<br>3. Đã xác nhận `text-white` trên pill `Đã hủy` trong Light Theme và màu `BACKLOG = #94a3b8` tách biệt `CANCELLED = #64748b` trên `Reports`. |
| **M5 (Bước 3.2–3.3)** | 1. QA Test Report xác nhận **100% test case P0/P1 PASS** trên ứng dụng chạy thật (US-01..US-05, EC-01..EC-11, test chéo 6 cụm KPI).<br>2. Không còn bug **P0 hoặc P1** mở (QA Lead giữ quyền VETO theo Rule R5).<br>3. QA Lead phát hành biên bản Quality Sign-off. |
| **M6 (Bước 3.4–3.5)** | 1. **Staging (3.4):** Đã tạo snapshot DB trước migrate, `prisma migrate deploy` thành công, smoke test Staging PASS.<br>2. **Production (3.5):** Đã tạo **snapshot/backup DB Production bắt buộc** trước khi chạy migration, `prisma migrate deploy` thành công, deploy build Production xanh và monitor ổn định (0 lỗi 500/400 bất thường, không lỗi SSE/SWR). |

---

## 4. Dependencies & Critical Path

### Chuỗi đường găng (Critical Path)
`1.5 (Sprint Plan)` → `1.6 (TDD)` → `2.1 (Implementation)` → `2.2 (Review & Security)` → `3.1 (UX-UI Reflection)` → `3.2 (QA Real-App Test)` → `3.3 (QA Sign-off)` → `3.4 (Staging Deploy)` → `3.5 (Production Deploy)`

> **Ghi chú quy trình:** Toàn bộ các bước từ 1.6 đến 3.5 nằm trên đường găng tuần tự để bảo đảm nguyên tắc **Two-Eyes** (Rule R4: không tự review/approve) và **Gate tuần tự** (UX-UI Reflection hoàn tất chỉnh sửa UI trước khi QA thực thi full regression & sign-off; Staging migrate & smoke test PASS trước khi chạm Production).

### Ma trận Phụ thuộc & Rủi ro Liên quan

| Bước / Milestone | Phụ thuộc đầu vào (Predecessor) | Điều kiện mở khóa (Gate) | Rủi ro cần kiểm soát (`RESOURCE`) |
|---|---|---|---|
| **M1 (1.6 TDD)** | Bước 1.4 (`RESOURCE`), Bước 1.2 (`AC`), Bước 1.3 (`UI-UX`) | Có Sprint Plan 1.5 đã chốt timeline & phạm vi | `RSK-01`, `RSK-02`, `RSK-03` |
| **M2 (2.1 Code)** | M1 (Bước 1.6 TDD) | TDD đã chốt tên field, shared helper & 6 cụm KPI | `RSK-01` → `RSK-05` |
| **M3 (2.2 Review)** | M2 (Bước 2.1 Code) | Có `/verify-pr` toàn `PASS` + `CODE-GRAPH.md`/`.pdf` cập nhật | `RSK-02`, bảo mật phân quyền `VIEWER` |
| **M4 (3.1 UXR)** | M3 (Bước 2.2 Merge) | Code đã merge và chạy được ứng dụng thật trên môi trường local/test | `RSK-05` (Light Theme CSS, màu `Reports`) |
| **M5 (3.2–3.3 QA)** | M4 (Bước 3.1 UXR) | UX-UI Reflection PASS, mọi fix UI (nếu có) đã hoàn tất | `RSK-03` (chia cho 0), `RSK-04` (SWR/SSE & `startDate`) |
| **M6 (3.4–3.5 Deploy)** | M5 (Bước 3.3 QA Sign-off) | QA Lead Sign-off (0 bug P0/P1) & có snapshot DB trước migrate | `RSK-01` (Migration PostgreSQL Production) |

---

## 5. Tracking Board (Task Board Theo dõi Sprint)

> **Quy ước cập nhật:** Senior Developer và các agent cập nhật trạng thái thông qua Step File & `PLAN-MASTER.md` sau mỗi bước hoàn thành. Trong Bước 2.1, các hạng mục `TSK-02` → `TSK-08` được gộp trong cùng phiên thực thi của Senior Developer nhưng tách dòng để kiểm đếm đầy đủ phạm vi, tránh sót endpoint hoặc màn hình KPI.

| Task ID | Bước | Hạng mục công việc | Assignee | Estimate | Priority | Phụ thuộc | Status |
|---|---|---|---|---|---|---|---|
| **TSK-01** | **1.6** | Viết TDD: chốt tên field DB, thiết kế 1 shared domain helper backend, hợp đồng 3 API, ma trận 6 cụm KPI/chia 0, kế hoạch migration & SWR/SSE | `tech-lead` | 0.50d | P1 | 1.5 | ⬜ Todo |
| **TSK-02** | **2.1** | Cập nhật `prisma/schema.prisma` (thêm các trường nullable `cancelReason`, `cancelledAt`, `startDate`/`startedAt`) & tạo Prisma migration + cập nhật `src/lib/types.ts`, `constants.ts` (`BOARD_COLUMN_STATUSES` vs `TASK_STATUSES`) | `senior-developer` | 0.20d | P1 | TSK-01 | ⬜ Todo |
| **TSK-03** | **2.1** | Viết **1 shared helper duy nhất** (validate `cancelReason` 3–1000 ký tự, set/clear `cancelledAt`/`completedAt`, auto-fill/clear `startDate` không ghi đè, log `Activity`) & đấu nối vào cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]`, `POST /api/projects/[projectId]/tasks` | `senior-developer` | 0.30d | P1 | TSK-02 | ⬜ Todo |
| **TSK-04** | **2.1** | Cập nhật đồng bộ 6 cụm KPI/Overdue/Urgent loại trừ `CANCELLED` & chặn chia 0: `dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board` | `senior-developer` | 0.25d | P1 | TSK-03 | ⬜ Todo |
| **TSK-05** | **2.1** | Cập nhật `TaskDialog` & `NewTaskDialog`: dropdown `Đã hủy` (`#64748b`, `text-white` trong `valueTemplate`), Inline Cancel Reason Card + Banner Đã hủy, `<Input type="datetime-local" />` + nút `Now`/`X` + Soft Warning + sync state `startDateLocal` khi prop `task` đổi | `senior-developer` | 0.30d | P1 | TSK-03 | ⬜ Todo |
| **TSK-06** | **2.1** | Cập nhật `BoardView`: mặc định 5 cột, Chip `Đã hủy (N)` (`Alt+H`), Bảng lưu trữ Auto Size `*` (R14), kéo thả sang `IN_PROGRESS` lấy `startDate` từ response `PATCH` (không bịa optimistic) | `senior-developer` | 0.20d | P1 | TSK-03, TSK-04 | ⬜ Todo |
| **TSK-07** | **2.1** | Cập nhật `MyWorkView` (ẩn mặc định, vô hiệu quick-toggle với icon `Ban`), `Reports` (`STATUS_COLORS.BACKLOG = #94a3b8`), `Dashboard`, `SprintDetailDialog`, invalidate SWR cache & SSE `TASK_CHANGED` | `senior-developer` | 0.15d | P1 | TSK-04, TSK-05 | ⬜ Todo |
| **TSK-08** | **2.1** | Chạy `/verify-pr` (toàn `PASS`), cập nhật `code-graph/CODE-GRAPH.md` + `CODE-GRAPH.pdf` (R3) | `senior-developer` | 0.10d | P1 | TSK-02..07 | ⬜ Todo |
| **TSK-09** | **2.2** | Code Review PR & chạy `security-audit-stride` (schema, `VIEWER` auth, validation), quyết định merge | `tech-lead` | 0.50d | P1 | TSK-08 | ⬜ Todo |
| **TSK-10** | **3.1** | UX-UI Reflection: chạy app thật, chụp screenshot các màn hình thay đổi, phản biện 4 trục R1–R4 & Rule R14, sửa nếu phát hiện lỗi | `ux-ui-reflection` | 0.50d | P1 | TSK-09 | ⬜ Todo |
| **TSK-11** | **3.2** | QA Test trên app thật: verify US-01..US-05, EC-01..EC-11, 3 endpoint API, 6 cụm KPI/chia 0, regression test | `qa-engineer` | 0.50d | P1 | TSK-10 | ⬜ Todo |
| **TSK-12** | **3.3** | QA Lead review test report, xác nhận 0 bug P0/P1 & ký Quality Sign-off | `qa-lead` | 0.25d | P1 | TSK-11 | ⬜ Todo |
| **TSK-13** | **3.4** | Snapshot DB Staging, chạy `prisma migrate deploy`, deploy Staging & verify smoke test | `devops-engineer` | 0.25d | P1 | TSK-12 | ⬜ Todo |
| **TSK-14** | **3.5** | Duyệt Staging, **snapshot DB Production**, chạy `prisma migrate deploy`, deploy Production & monitor sau phát hành | `devops-lead` | 0.25d | P1 | TSK-13 | ⬜ Todo |

---

## 6. Watch-out Vận hành & Quy tắc Escalation

### 4 Watch-out Bắt buộc Theo dõi suốt Sprint (từ Bước 1.3 & 1.4)
1. **Shared Helper duy nhất ở Backend (`RSK-02`):** Tech Lead (1.6) phải thiết kế và Senior Dev (2.1) phải dùng chung **1 helper duy nhất** cho cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]` và `POST /api/projects/[projectId]/tasks` — tránh lệch validation `cancelReason` hoặc rule auto-fill/xóa trống `startDate`.
2. **Đủ 6 cụm KPI/Overdue & Chặn chia 0 (`RSK-03`):** Kiểm đếm đủ 6 cụm (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) ở cả TDD (1.6), Implementation (2.1) và QA Test (3.2); đảm bảo trả về `0`/`null` khi tất cả task bị hủy (không sinh `NaN`).
3. **Client State, SWR & CSS Light Theme (`RSK-04`, `RSK-05`):**
   - Không tự bịa timestamp `startDate` optimistic phía client khi kéo thả sang `IN_PROGRESS` — luôn đồng bộ từ response `PATCH`.
   - Sync state `startDateLocal` trong `TaskDialog` khi `task` prop cập nhật từ server.
   - Bọc nhãn pill `Đã hủy` bằng `<span className="... text-white">` trong `valueTemplate` để không bị CSS `[data-theme="light"] .p-dropdown-label` đè tối màu.
   - Đổi `STATUS_COLORS.BACKLOG` trong `reports/page.tsx` về `#94a3b8` để `#64748b` dành riêng cho `CANCELLED`.
4. **An toàn Migration DB (`RSK-01`):** Toàn bộ cột mới bắt buộc nullable (`DateTime?`, `String?`); chạy kiểm chứng `prisma migrate deploy` + snapshot trên Staging (3.4) và **bắt buộc snapshot DB Production** trước khi chạy migrate ở Bước 3.5.

### Ngưỡng Escalate lên Engineering Manager
- **Blocker kỹ thuật/môi trường:** Bị chặn quá **4 giờ** làm việc (hoặc quá 24h theo quy chuẩn chung) không tự tháo gỡ được.
- **Trễ tiến độ Sprint:** Tổng tiến độ trễ > **20%** (> 1 ngày làm việc so với mốc 5 ngày).
- **Scope Creep:** Phát sinh yêu cầu mới ngoài PRD/AC đã chốt (ví dụ thêm trường khác, đổi workflow phê duyệt hủy, backfill dữ liệu cũ).

---

## 7. Sprint Definition of Done (DoD Tổng) & Phê duyệt

### Sprint Definition of Done
- [ ] Toàn bộ 6 Milestones (**M1 → M6**) đạt đủ Exit Criteria tương ứng.
- [ ] Tất cả hạng mục **Priority P1** (`TSK-01` → `TSK-14`) hoàn thành (`✅ Done`).
- [ ] Báo cáo `/verify-pr`, `security-audit-stride`, UX-UI Reflection (kèm screenshots app thật) và QA Sign-off (0 bug P0/P1) đều `PASS`.
- [ ] Tài liệu TDD, `CODE-GRAPH.md`/`.pdf` và các step file được cập nhật đầy đủ, chuyển đổi `.docx`/`.pdf` đúng Rule R1.
- [ ] Production đã deploy kèm migration DB an toàn và không ghi nhận cảnh báo lỗi sau phát hành.

### Phê duyệt Kế hoạch Sprint
| Vai trò | Trạng thái | Ghi chú |
|---|---|---|
| **Project Manager (L3)** | ✅ Đã lập & chốt kế hoạch | `2026-12-01` — Chuyển giao M1 (Bước 1.6) cho Tech Lead |
| **Engineering Manager (L2)** | ✅ Đã phê duyệt nguồn lực & P1 | Tham chiếu `RESOURCE-task-lifecycle-updates.md` |
| **Tech Lead (L3)** | ⬜ Tiếp nhận thực thi M1 (1.6) | Đọc `TDD` input từ `AC`, `UI-UX`, `RESOURCE`, `SPRINT` |
| **QA Lead (L3)** | ⬜ Theo dõi testability & chuẩn bị M5 | Xác nhận coverage US-01..US-05, EC-01..EC-11 |
