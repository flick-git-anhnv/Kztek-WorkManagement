---
task: task-lifecycle-updates
created: 2026-12-01
updated: 2026-12-01
status: done
workflow: WF-FEATURE
priority: P1
---

# PLAN MASTER: Cập nhật vòng đời công việc — Trạng thái "Hủy" (Cancelled) & Ngày bắt đầu thực hiện (`startDate`/`startedAt`)

> File này CHỈ chứa tổng quan + trạng thái. Chi tiết từng bước (mô tả đầy đủ, Handoff Log, artifact chi tiết) nằm ở `steps/STEP-[N.M]-[tên].md` tương ứng — xem cột "Step file" bên dưới.

## Mô tả
Mở rộng và chuẩn hóa vòng đời công việc trên toàn hệ thống (DB PostgreSQL, Backend API, Task Detail, Kanban Board, MyWork, Dashboard, Reports, Sprints) với 2 nhóm nâng cấp:
1. **Trạng thái "Hủy" (`CANCELLED`)**:
   - Bổ sung trạng thái "Hủy" vào Task Detail dropdown, API/DB, bộ lọc và báo cáo.
   - **Kanban Board**: Ẩn công việc trạng thái "Hủy" khỏi Kanban Board mặc định; chỉ hiển thị khi người dùng bật bộ lọc trạng thái hoặc xem tại tab/danh sách.
   - **Overdue & KPI**: Loại trừ hoàn toàn công việc trạng thái "Hủy" khỏi logic tính quá hạn (Overdue) và tỷ lệ hoàn thành KPI.
   - **Lý do hủy bắt buộc**: Khi chuyển công việc sang trạng thái "Hủy", bắt buộc nhập lý do hủy (validate ở cả UI và API).
2. **Ngày bắt đầu thực hiện (`startDate` / `startedAt`)**:
   - Cho phép người dùng nhập và chỉnh sửa thủ công ngày/giờ bắt đầu thực hiện trên giao diện Task Detail (và đồng bộ qua API/DB).
   - Tự động điền ngày giờ hiện tại khi task chuyển sang trạng thái **"Đang thực hiện"** (`IN_PROGRESS`) **nếu chưa có ngày bắt đầu**; tuyệt đối **KHÔNG ghi đè** nếu người dùng đã nhập trước đó.

## Nguồn yêu cầu
- Yêu cầu gốc: Gộp 2 yêu cầu cập nhật vòng đời công việc (1) Bổ sung trạng thái "Hủy" (`CANCELLED`) kèm quy tắc Kanban/Overdue/KPI/Lý do hủy bắt buộc và (2) Bổ sung trường Ngày bắt đầu thực hiện (`startDate`/`startedAt`) hỗ trợ nhập tay + tự động điền khi chuyển sang `IN_PROGRESS` nếu chưa có.
- Workflow: WF-FEATURE — Yêu cầu tính năng mới (có thay đổi UI nên bắt buộc có UX-UI Reflection; giữ cấu trúc tinh gọn bỏ qua CTO và gộp code cho Senior Developer).
- Agent chain: PM → BA → UX → EM → PJM → TL (Design) → SD (Code + `/verify-pr` + CODE-GRAPH) → TL (Review + `security-audit-stride`) → UXR (UX-UI Reflection) → QAE (Real-app Test) → QAL (Sign-off) → DOE (Staging) → DOL (Production)

## Phases & Steps

> **Session isolation (GEMINI.md §16.5):** Mỗi bước ⬜/🔄 PHẢI chạy tách session — LOCAL dùng `Agent` subagent, WEB dùng `RemoteTrigger`. Agent/trigger tự tạo/cập nhật step file riêng, commit+push, rồi cập nhật đúng 1 dòng status ở bảng dưới đây.

### Phase 1: Phân tích & Thiết kế
| # | Bước | Agent | Status | Step file | Hoàn thành lúc |
|---|------|-------|--------|-----------|-----------------|
| 1.1 | Viết PRD cho trạng thái "Hủy" (`CANCELLED`, Kanban/Overdue/KPI/Lý do hủy) & Ngày bắt đầu thực hiện (`startDate`/`startedAt`, nhập tay + auto-fill khi `IN_PROGRESS`) | product-manager | ✅ | `steps/STEP-1.1-prd.md` | 2026-12-01 10:42 |
| 1.2 | Chi tiết hóa User Story & Acceptance Criteria (Task Detail, modal lý do hủy, Kanban filter, Overdue/KPI exclusion, rule auto-fill không ghi đè `startDate`/`startedAt`) | business-analyst | ✅ | `steps/STEP-1.2-user-stories-ac.md` | 2026-12-01 10:49 |
| 1.3 | Thiết kế UI/UX mockup & user flow (dropdown/badge "Hủy", dialog/form lý do hủy bắt buộc, bộ lọc xem việc đã hủy, control nhập/sửa `startDate`/`startedAt` trong Task Detail) | ui-ux-designer | ✅ | `steps/STEP-1.3-ui-ux-design.md` | 2026-12-01 10:59 |
| 1.4 | Đánh giá nguồn lực, xác nhận priority P1 & phân bổ thực thi | engineering-manager | ✅ | `steps/STEP-1.4-resource-estimate.md` | 2026-12-01 11:01 |
| 1.5 | Lập kế hoạch sprint, timeline & task board theo dõi | project-manager | ✅ | `steps/STEP-1.5-sprint-plan.md` | 2026-12-01 11:04 |
| 1.6 | Viết Technical Design Doc (Prisma schema `CANCELLED`/`cancelReason`/`cancelledAt`/`startDate`/`startedAt`, API validation & auto-fill logic, công thức Overdue/KPI, UI state, SWR cache invalidation) & chia task | tech-lead | ✅ | `steps/STEP-1.6-tech-design.md` | 2026-12-01 11:12 |

### Phase 2: Triển khai & Review
| # | Bước | Agent | Status | Step file | Hoàn thành lúc |
|---|------|-------|--------|-----------|-----------------|
| 2.1 | Triển khai Prisma migration, API validation (`cancelReason` bắt buộc, auto-fill `startDate`/`startedAt` không ghi đè), logic loại trừ `CANCELLED` khỏi Overdue/KPI, UI Task Detail/Kanban/MyWork/Reports/Dashboard, chạy `/verify-pr` & cập nhật `CODE-GRAPH.md` + PDF | senior-developer | ✅ | `steps/STEP-2.1-implement-feature.md` | 2026-12-01 11:39 |
| 2.2 | Code review PR & chạy `security-audit-stride` (kiểm tra DB schema migration, validation `cancelReason` & `startDate`/`startedAt`, authorization chuyển trạng thái), quyết định merge | tech-lead | ✅ | `steps/STEP-2.2-code-review-security.md` | 2026-12-01 11:42 |

### Phase 3: UX-UI Reflection, Kiểm thử & Deploy
| # | Bước | Agent | Status | Step file | Hoàn thành lúc |
|---|------|-------|--------|-----------|-----------------|
| 3.1 | UX-UI Reflection: chạy app thật, chụp screenshot các màn hình thay đổi (Task Detail dropdown "Hủy" + modal lý do hủy + trường ngày bắt đầu thực hiện, Kanban ẩn mặc định/lọc, MyWork/Reports/Dashboard), phản biện 4 trục R1–R4 & re-review | ux-ui-reflection | ✅ | `steps/STEP-3.1-ux-ui-reflection.md` | 2026-12-01 11:51 |
| 3.2 | Thực thi test plan trên app thật (chạy ứng dụng thực tế): verify chuyển "Hủy" bắt buộc lý do, Kanban ẩn mặc định & lọc xem lại, loại trừ Overdue/KPI, nhập tay & auto-fill `startDate`/`startedAt` khi sang `IN_PROGRESS` không ghi đè giá trị cũ, regression test | qa-engineer | ✅ | `steps/STEP-3.2-qa-testing.md` | 2026-12-01 12:04 |
| 3.3 | QA Sign-off chất lượng, xác nhận không còn lỗi P0/P1 | qa-lead | ✅ | `steps/STEP-3.3-qa-signoff.md` | 2026-12-01 12:06 |
| 3.4 | Deploy lên staging (bao gồm migration DB an toàn) & verify smoke test | devops-engineer | ✅ | `steps/STEP-3.4-deploy-staging.md` | 2026-12-01 12:11 |
| 3.5 | Approve staging, deploy production & monitor sau phát hành | devops-lead | ✅ | `steps/STEP-3.5-deploy-production.md` | 2026-12-01 12:14 |

## Artifacts dự kiến (tổng)
- [ ] `docs/prd/PRD-task-lifecycle-updates.md`
- [ ] `docs/specs/AC-task-lifecycle-updates.md` & `docs/design/UI-UX-task-lifecycle-updates.md`
- [ ] `docs/tech/TDD-task-lifecycle-updates.md`
- [ ] `prisma/schema.prisma` + migration scripts (`CANCELLED`, `cancelReason`, `cancelledAt`, `startDate`/`startedAt`)
- [ ] Backend APIs: `src/app/api/projects/[projectId]/tasks/`, `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/my-work/route.ts`, `src/app/api/me/stats/`, API báo cáo/dashboard/sprints liên quan
- [ ] Frontend UI: `src/components/board/task-dialog.tsx`, `src/components/board/new-task-dialog.tsx` (nếu hiển thị/chọn ngày bắt đầu), `src/app/projects/[projectId]/board/page.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx`, `dashboard/page.tsx`, `sprints/page.tsx`, `src/lib/types.ts`
- [ ] `code-graph/CODE-GRAPH.md` + `code-graph/CODE-GRAPH.pdf` (cập nhật ở Bước 2.1)
- [ ] Báo cáo `/verify-pr`, `security-audit-stride`, UX-UI Reflection report (kèm screenshots), QA Test Report (real-app) & Sign-off

## Blockers
Không có

## Quyết định / Ghi chú tổng
- **Gộp phạm vi 2 tính năng vòng đời Task**: Triển khai cùng lúc trạng thái `CANCELLED` và trường `startDate`/`startedAt` trong một chu trình WF-FEATURE giúp tránh chạy migration DB và sửa `TaskDialog` / API `/tasks` hai lần liên tiếp, đảm bảo nhất quán SWR cache và công thức báo cáo/KPI.
- **Rút gọn có chủ đích trong WF-FEATURE**: Bỏ qua bước **CTO** (mở rộng trạng thái & trường dữ liệu trên kiến trúc Next.js + Prisma PostgreSQL hiện có, không thay đổi kiến trúc lớn) và gộp phần code vào **Senior Developer** (không tách Junior Dev).
- **Không bỏ qua cổng bắt buộc**: Giữ nguyên `security-audit-stride` ở Bước 2.2 (vì đụng DB schema & validate input) và **UX-UI Reflection** ở Bước 3.1 (vì có thay đổi UI).
- **Quy tắc real-app & R1/R14**: Bước 3.2 (QAE) bắt buộc kiểm thử trên ứng dụng chạy thật; mọi file `.md` tạo/sửa phải chạy `md_to_docx_kztek.py` theo rule R1; UI tuân thủ R14 (căn giữa dọc, phím tắt/tooltip nếu cần, bảng auto size).

## Lịch sử cập nhật
| Ngày | Cập nhật | Agent |
|------|----------|-------|
| 2026-12-01 | Plan tạo mới (gộp Trạng thái Hủy & Ngày bắt đầu thực hiện) | task-planner |

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
**Cách đọc nhanh:** đọc MASTER trước → nếu cần chi tiết bước cụ thể mới mở step file tương ứng.
