---
step: 1.4
plan: ../PLAN-MASTER.md
agent: engineering-manager
status: done
completed_at: 2026-12-01 11:01
deps: ["1.3"]
---

# STEP 1.4 — Đánh giá nguồn lực, Priority P1 & Phân bổ thực thi

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 1.3 (`steps/STEP-1.3-ui-ux-design.md`).
- PRD, AC và UI/UX Spec từ các bước trước.

## Nhiệm vụ
Đánh giá effort, rủi ro kỹ thuật/nghiệp vụ (migration dữ liệu production PostgreSQL, đồng bộ nhiều màn hình báo cáo/KPI, caching SWR), chốt priority P1 và xác nhận phân bổ Senior Developer thực thi trọn gói + Tech Lead review/security audit + UX-UI Reflection + QA.

## Definition of Done
- [x] Xác nhận effort ước lượng cho Phase 1.6–Phase 3 và danh sách rủi ro + phương án giảm thiểu.
- [x] Xác nhận không cần escalate CTO (không đổi kiến trúc tổng thể) và ghi rõ quyết định phân bổ vào step file / Handoff Payload.

## Đã làm
- Đọc `PLAN-MASTER.md`, Handoff Payload Bước 1.3, đối chiếu phạm vi tại `docs/specs/AC-task-lifecycle-updates.md` & `docs/design/UI-UX-task-lifecycle-updates.md`, và kiểm tra model `Task` trong `prisma/schema.prisma`.
- Lập tài liệu phân bổ nguồn lực `docs/planning/RESOURCE-task-lifecycle-updates.md`:
  - Ước lượng tổng effort cho Phase 1.5–Phase 3 là **~4.50 ngày công** (1.5 ngày code cho Senior Dev, 1.0 ngày Design + Review/Security cho Tech Lead, 1.75 ngày cho PJM/UXR/QA/DevOps), gói gọn trong 1 Sprint ngắn.
  - Phân tích 5 nhóm rủi ro chính (`RSK-01` Migration PostgreSQL & dữ liệu `NULL`; `RSK-02` Lệch logic giữa 2 endpoint `PATCH` và `POST`; `RSK-03` Sai lệch số liệu/chia cho 0 trên 6 màn hình KPI; `RSK-04` Stale SWR cache & guard sync `startDate` trên `TaskDialog`; `RSK-05` Xung đột CSS Light Theme & màu `Reports`) kèm phương án giảm thiểu.
  - Chốt **Priority P1** và xác nhận **không cần escalate CTO**.
  - Phê duyệt phân bổ **Senior Developer** thực thi trọn gói (không tách Junior Dev), **Tech Lead** giữ Design (1.6) + Review & `security-audit-stride` (2.2), giữ nguyên **UX-UI Reflection** (3.1), **QA Engineer/Lead** test app thật & sign-off (3.2–3.3), **DevOps** migrate & deploy (3.4–3.5).
- Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` xuất `.docx` & `.pdf` cho toàn bộ `.md` tạo mới/cập nhật theo Rule R1.

## Artifact
- `docs/planning/RESOURCE-task-lifecycle-updates.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.4-resource-estimate.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Chốt Priority P1:** Giải quyết ngay sai lệch KPI/Overdue do thiếu trạng thái `CANCELLED` và bổ sung `startDate`/`startedAt` trong cùng 1 đợt migration để tránh sửa DB/API/Dialog 2 lần.
- **Không escalate CTO:** `Task.status` trong `prisma/schema.prisma` là `String` (không phải PostgreSQL `enum`) và các trường mới (`cancelReason`, `cancelledAt`, `startDate`/`startedAt`) đều nullable (`ADD COLUMN ... NULL`), nằm hoàn toàn trong kiến trúc Next.js + Prisma + SWR + SSE hiện hành.
- **Phân bổ thực thi tập trung (Single-Owner Coding):** Giao trọn gói Bước 2.1 cho **Senior Developer** (không tách Junior Dev) để đảm bảo tính nhất quán giữa shared helper backend, 6 màn hình KPI và state `TaskDialog`/`BoardView`.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không đánh giá lại effort (~4.50 ngày công, 1 Sprint ngắn), không thay đổi Priority P1, không mở lại quyết định gộp code cho 1 Senior Developer hay quyết định không escalate CTO.
- watch_out: (1) Bắt buộc thiết kế 1 shared helper duy nhất ở Backend cho cả `PATCH /api/tasks/[taskId]`, `PATCH /api/projects/[projectId]/tasks/[taskId]` và `POST /api/projects/[projectId]/tasks` để không lệch validation `cancelReason` và rule auto-fill/xóa trống `startDate`; (2) Đối chiếu đủ 6 cụm KPI/Overdue (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) và chặn lỗi chia cho 0; (3) Khi chạy app/SWR, không bịa `startDate` optimistic phía client khi kéo thả sang `IN_PROGRESS` — luôn lấy từ response `PATCH`, đồng thời lưu ý 3 watch-out CSS/state/Reports từ Bước 1.3; (4) Đảm bảo Bước 3.4 chạy migration trên Staging + snapshot DB trước Production.
- next_inputs: `docs/planning/RESOURCE-task-lifecycle-updates.md` (cho Project Manager lập Sprint Plan ở Bước 1.5), kết hợp với `docs/specs/AC-task-lifecycle-updates.md` và `docs/design/UI-UX-task-lifecycle-updates.md` (cho Tech Lead thiết kế kỹ thuật ở Bước 1.6).

## Commit
- Hash: ghi nhận tại commit hoàn tất Bước 1.4
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
