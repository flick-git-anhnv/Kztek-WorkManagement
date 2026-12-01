---
step: 1.5
plan: ../PLAN-MASTER.md
agent: project-manager
status: done
completed_at: 2026-12-01 11:04
deps: ["1.4"]
---

# STEP 1.5 — Lập kế hoạch Sprint, Timeline & Task Board

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 1.4 (`steps/STEP-1.4-resource-estimate.md`).
- Kết quả ước lượng nguồn lực và priority P1 từ Engineering Manager (`docs/planning/RESOURCE-task-lifecycle-updates.md`).

## Nhiệm vụ
Lập kế hoạch timeline, milestone cho từng phase (Technical Design → Implementation & Review → UX-UI Reflection → QA Real-app Test → Staging/Production Deploy) và chia hạng mục theo dõi tiến độ.

## Definition of Done
- [x] Chốt timeline/milestone rõ ràng cho toàn bộ các bước còn lại trong `PLAN-MASTER.md`.
- [x] Xác định dependencies và tiêu chí hoàn thành từng milestone để Tech Lead bắt đầu thiết kế kỹ thuật.

## Đã làm
- Đọc `docs/planning/RESOURCE-task-lifecycle-updates.md`, `PLAN-MASTER.md` và Handoff Payload Bước 1.4.
- Lập tài liệu `docs/planning/SPRINT-task-lifecycle-updates.md` (`SPRINT-2026-12-W1`, 5 ngày làm việc `2026-12-01` → `2026-12-05`, ~4.50 ngày công tổng / 4.25 ngày công cho Phase 1.6–Phase 3):
  - Thiết lập **6 Milestones (M1 → M6)** phủ từ Bước 1.6 đến Bước 3.5 kèm Exit Criteria chi tiết cho từng milestone.
  - Xác định Critical Path tuần tự `1.6 → 2.1 → 2.2 → 3.1 → 3.2 → 3.3 → 3.4 → 3.5` và ma trận phụ thuộc gắn trực tiếp với các rủi ro `RSK-01..RSK-05`.
  - Lập **Tracking Board (`TSK-01` → `TSK-14`)** chi tiết hóa các hạng mục trong Bước 2.1 (`TSK-02`..`TSK-08`) cho 1 owner Senior Developer để kiểm đếm đủ 3 route API, 6 cụm KPI/Overdue, UI/SWR/SSE, `/verify-pr` và `CODE-GRAPH`.
  - Ghi nhận đầy đủ 4 nhóm Watch-out vận hành & ngưỡng Escalate lên Engineering Manager.
- Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` xuất `.docx` và `.pdf` cho các file `.md` tạo mới/cập nhật theo Rule R1.

## Artifact
- `docs/planning/SPRINT-task-lifecycle-updates.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.5-sprint-plan.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Chốt Sprint ngắn `SPRINT-2026-12-W1` (`2026-12-01` → `2026-12-05`):** Gói gọn Phase 1.6–Phase 3 (4.25 ngày công còn lại) trong 1 tuần làm việc, giữ Priority P1 và Single-Owner Coding cho Senior Developer theo quyết định Bước 1.4.
- **Giữ Critical Path tuần tự qua các Quality Gates:** Bảo toàn thứ tự `2.2 (Review/Security)` → `3.1 (UX-UI Reflection)` → `3.2 (QA Real-App Test)` → `3.3 (QA Sign-off)` → `3.4 (Staging)` → `3.5 (Production)` để tuân thủ Two-Eyes Principle (Rule R4) và đảm bảo UI chỉnh xong trước khi QA sign-off.
- **Phân rã Tracking Board cho Bước 2.1 (`TSK-02`..`TSK-08`):** Dù giao trọn gói 1 Senior Developer, tách 7 đầu việc theo dõi cụ thể giúp Tech Lead và QA đối chiếu đủ shared helper, 3 route API, 6 cụm KPI/Overdue và các màn hình UI.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không lập lại Sprint Plan, timeline hay phân bổ nguồn lực (`SPRINT-2026-12-W1`, ~4.25 ngày công còn lại cho Phase 1.6–3, Priority P1, 1 Senior Developer thực thi trọn gói Bước 2.1, không escalate CTO).
- watch_out: (1) TDD Bước 1.6 PHẢI chốt tên field Prisma (`startedAt` vs `startDate`) và thiết kế **1 shared domain helper duy nhất** dùng chung cho cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]`, và `POST /api/projects/[projectId]/tasks`; (2) Ma trận công thức loại trừ `CANCELLED` & chặn chia cho 0 phải phủ đủ 6 cụm (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`); (3) Chốt trong TDD cơ chế sync `startDateLocal` trên `TaskDialog`, cấm bịa `startDate` optimistic phía client khi kéo thả `/board` sang `IN_PROGRESS`, bọc `text-white` cho pill `Đã hủy` trong Light Theme và đổi `STATUS_COLORS.BACKLOG` về `#94a3b8` trên `Reports`; (4) Kế hoạch migration phải dùng cột nullable và yêu cầu snapshot DB ở cả Staging (3.4) lẫn Production (3.5).
- next_inputs: `docs/planning/SPRINT-task-lifecycle-updates.md`, `docs/planning/RESOURCE-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`, `docs/design/UI-UX-task-lifecycle-updates.md`.

## Commit
- Hash: ghi nhận tại commit hoàn tất Bước 1.5
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
