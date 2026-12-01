---
step: 3.1
plan: ../PLAN-MASTER.md
agent: ux-ui-reflection
status: done
completed_at: 2026-12-01 11:51
deps: ["2.2"]
---

# STEP 3.1 — UX-UI Reflection (Chạy app thật & phản biện 4 trục)

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 2.2 (`steps/STEP-2.2-code-review-security.md`).
- UI/UX Design Doc (`docs/design/UI-UX-task-lifecycle-updates.md`) và code đã được Tech Lead duyệt ở Bước 2.2.

## Nhiệm vụ
Khởi chạy ứng dụng thật (Next.js + PostgreSQL 17), thao tác thực tế và chụp screenshot các màn hình thay đổi (Task Detail dropdown trạng thái "Hủy", dialog/form nhập lý do hủy bắt buộc, hiển thị lý do hủy, trường Ngày bắt đầu thực hiện `startDate`/`startedAt`, Kanban Board ẩn mặc định & bộ lọc xem việc đã hủy, MyWork/Reports/Dashboard). Thực hiện phản biện 4 trục R1–R4, kiểm tra 3 quy chuẩn R14, yêu cầu sửa và re-review đến khi đạt chuẩn.

## Definition of Done
- [x] Có bằng chứng screenshot chạy app thật cho tất cả màn hình bị tác động.
- [x] Hoàn thành phản biện 4 trục R1–R4 và kiểm tra R14 (căn giữa dọc, phím tắt/tooltip, bảng auto size `*`, không overflow/cắt chữ).
- [x] Không còn issue UX/UI mức Critical/Major sau re-review.

## Đã làm
- Khởi chạy Next.js dev server (`http://localhost:3000`) + PostgreSQL 17, dùng Playwright (Edge Headless) đăng nhập `alice@demo.dev` và thao tác thực tế qua `/board`, `NewTaskDialog`, `TaskDialog`, `/my-work`, `/projects/[projectId]/reports`, `/dashboard`, `/sprints` & `SprintDetailDialog`.
- Chụp 20 screenshot thật lưu tại `docs/ux-review/screenshots/2026-12-01/` (bao gồm Light Theme, Dark Theme, Desktop 1440×900, Mobile 375×812, Empty State, Validation Error, Soft Warning, Auto-fill `startedAt`) và đọc ảnh trực quan.
- Kiểm tra Rule R14 & CSS thực tế: pill `Đã hủy` giữ `rgb(255, 255, 255)` trên `#64748b` ở cả Light & Dark Theme; bảng lưu trữ công việc đã hủy (`Alt+H`) đạt `1138px / 1140px` (Auto Size `*`), `verticalAlign: middle` đồng bộ, không lỗi console.
- Viết báo cáo phản biện 4 trục R1–R4 tại `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md` và xuất DOCX/PDF bằng `md_to_docx_kztek.py`.

## Artifact
- `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md` (+ `.docx`, `.pdf`)
- `docs/ux-review/screenshots/2026-12-01/*.png` (20 screenshots thực nghiệm)

## Quyết định quan trọng
- **UX-UI Reflection PASS (0 Critical, 0 Major, 1 Minor):** Giao diện đạt chuẩn thiết kế `UI-UX-task-lifecycle-updates.md` và Rule R14 trên cả Light & Dark Theme, đủ điều kiện chuyển sang Bước 3.2 (QA Testing).
- **Ghi nhận Minor (`UX-001`):** `TaskDialog` mở từ `MyWorkView` dùng mặc định `canEdit = true` ở UI (backend vẫn chặn `VIEWER` 403) — ghi nhận vào report để bổ sung `projectRole` ở sprint cải tiến sau, không chặn release.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần chạy lại UX-UI review hay sửa UI trừ khi QA Engineer (Bước 3.2) phát hiện lỗi chức năng/hiển thị thực tế. Dữ liệu demo task `#16` đã được khôi phục sạch về `BACKLOG` (`startedAt = null`, `cancelReason = null`).
- watch_out: (1) `MyWorkView` mở `TaskDialog` với `canEdit = true` ở UI nhưng backend chặn `VIEWER` 403 — QA cần test API authorization với user `VIEWER`; (2) Khi test `Alt+H` trên `/board` bằng keyboard, đảm bảo focus không nằm trong `<input>`/`<textarea>`; (3) Kiểm tra kỹ auto-fill `startedAt` khi kéo thả card sang `IN_PROGRESS` (toast thông báo) và không ghi đè `startedAt` đã nhập tay.
- next_inputs: `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md`, `docs/specs/AC-task-lifecycle-updates.md`, `docs/tech/TDD-task-lifecycle-updates.md`, `src/app/board/board-view.tsx`, `src/components/board/task-dialog.tsx`.

## Commit
- Hash: 
- Đã push: 

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
