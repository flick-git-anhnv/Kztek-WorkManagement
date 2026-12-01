---
step: 1.3
plan: ../PLAN-MASTER.md
agent: ui-ux-designer
status: done
completed_at: 2026-12-01 10:59
deps: ["1.2"]
---

# STEP 1.3 — Thiết kế UI/UX Mockup & User Flow

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 1.2 (`steps/STEP-1.2-user-stories-ac.md`).
- User Stories & Acceptance Criteria từ Bước 1.2 (`docs/specs/AC-task-lifecycle-updates.md`).

## Nhiệm vụ
Thiết kế chi tiết giao diện và luồng tương tác tại `docs/design/UI-UX-task-lifecycle-updates.md`: (1) Badge/màu trạng thái "Hủy" trong Task Detail dropdown & danh sách; (2) Modal/inline form nhập lý do hủy bắt buộc + hiển thị lý do hủy trên Task Detail khi đã hủy; (3) Cơ chế ẩn mặc định trên Kanban Board & bộ lọc/tab xem việc đã hủy; (4) Control nhập/chỉnh sửa `startDate`/`startedAt` trên Task Detail tuân thủ Light Theme & rule R14.

## Definition of Done
- [x] Tạo `docs/design/UI-UX-task-lifecycle-updates.md` mô tả đầy đủ layout, token màu/badge, trạng thái validation lỗi, phím tắt/tooltip (R14) và responsive desktop/mobile web.
- [x] Đảm bảo hiển thị rõ ràng lý do hủy trên Task Detail và phản hồi trực quan khi `startDate`/`startedAt` được auto-fill hoặc sửa tay.
- [x] Chạy `python C:/Users/Admin/.gemini/scripts/md_to_docx_kztek.py` cho tài liệu `.md` tạo mới (theo R1).

## Đã làm
- Đọc `docs/specs/AC-task-lifecycle-updates.md` và đối chiếu trực tiếp cấu trúc UI/CSS hiện hành trên `src/app/globals.css`, `src/lib/constants.ts`, `src/components/board/task-dialog.tsx`, `src/components/board/new-task-dialog.tsx`, `src/app/board/board-view.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx` và `src/components/sprint/sprint-detail-dialog.tsx`.
- Tạo tài liệu đặc tả thiết kế `docs/design/UI-UX-task-lifecycle-updates.md` bám sát KZTEK Light Theme (`#FFFFFF`, `#F7F6FB`, `#F0EDF7`, `#251C53`, `#F05922`) và quy chuẩn Rule R14:
  - Quy chuẩn badge/pill `Đã hủy` (`#64748b`, icon `Ban`) trên `TaskDialog`, `MyWork`, `Reports`, `Dashboard`, `SprintDetailDialog`.
  - Thiết kế **Inline Cancel Reason Card** (auto-focus, bộ đếm `0/1000`, chip gợi ý nhanh, chặn submit `< 3` hoặc `> 1000` ký tự khi bấm Lưu / `Ctrl+S`) và **Banner Công việc đã hủy** khi mở task ở trạng thái `CANCELLED` (hỗ trợ `"Sửa lý do"`, khôi phục và chế độ read-only cho `VIEWER`).
  - Thiết kế cơ chế ẩn mặc định `CANCELLED` trên Kanban Board 5 cột và `/my-work`, kèm nút Chip `Đã hủy (N)` (`Alt+H`) chuyển sang Bảng Công Việc Đã Hủy Auto Size (`*`) tuân thủ R14 và vô hiệu hóa quick-toggle trên `/my-work`.
  - Thiết kế control `<Input type="datetime-local" />` + nút `"Now"` (`Clock`) + nút xóa nhanh (`X`), badge phản hồi `"Tự động ghi nhận"` (4s) khi backend auto-fill và Soft Warning màu vàng khi `startDate > dueDate` trong `TaskDialog` và `NewTaskDialog`.
- Render 3 sơ đồ luồng Mermaid (`render-diagram.py`) và 4 mockup Light Theme 2x DPI (`wireframe-*.png`) sắc nét, không tràn khung; xuất `UI-UX-task-lifecycle-updates.docx` & `.pdf` với 0 cảnh báo.

## Artifact
- `docs/design/UI-UX-task-lifecycle-updates.md`
- `docs/design/UI-UX-task-lifecycle-updates.docx`
- `docs/design/UI-UX-task-lifecycle-updates.pdf`
- `docs/design/images/UI-UX-task-lifecycle-updates_mmd01_96127763.png`
- `docs/design/images/UI-UX-task-lifecycle-updates_mmd02_dda1f5bb.png`
- `docs/design/images/UI-UX-task-lifecycle-updates_mmd03_a3332926.png`
- `docs/design/images/wireframe-task-dialog-cancel.png`
- `docs/design/images/wireframe-board-cancelled-filter.png`
- `docs/design/images/wireframe-mywork-cancelled.png`
- `docs/design/images/wireframe-startdate-states.png`
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-1.3-ui-ux-design.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Inline Cancel Reason Card thay cho Modal lồng Modal:** `TaskDialog` dùng cơ chế Explicit Save (`hasChanges` + `Lưu thay đổi / Ctrl+S`), nên đặt form nhập lý do hủy nội tuyến ngay đầu cột trái khi chọn `Đã hủy` giúp đồng bộ state `hasChanges` với các trường khác và tránh chồng popup.
- **Tách `BOARD_COLUMN_STATUSES` (5 cột) và `TASK_STATUSES` (6 trạng thái):** Giữ Kanban mặc định 5 cột sạch sẽ; khi lọc `Đã hủy` (qua Dropdown hoặc nút Chip `Alt+H`), chuyển sang Bảng Auto Size (`*`) thay vì ép cột thứ 6 gây chật chiều ngang và lộ dropzone hủy nhầm.
- **Tách màu `BACKLOG` (`#94a3b8`) và `CANCELLED` (`#64748b`) trong `Reports`:** Phát hiện `reports/page.tsx` đang gán `#64748b` cho `BACKLOG`; chốt đổi `BACKLOG` về `#94a3b8` (khớp `constants.ts`) để `#64748b` dành riêng cho `Đã hủy`.
- **Nút Quick-Toggle trên `/my-work` khi `CANCELLED`:** Thay checkbox bằng icon `Ban` vô hiệu hóa (`disabled`) thay vì ẩn hẳn để giữ thẳng hàng cột tiêu đề bên trái.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần thiết kế lại token màu `Đã hủy` (`#64748b`), luồng Inline Cancel Reason Card trên `TaskDialog`, bố cục nút Chip `Đã hủy (Alt+H)` + Bảng Auto Size (`*`) trên `/board`, hay layout `<Input type="datetime-local" />` + nút `Now`/`X` + Soft Warning `startDate > dueDate` trong `TaskDialog` & `NewTaskDialog`.
- watch_out: (1) `globals.css` có rule `[data-theme="light"] .p-dropdown .p-dropdown-label { color: #251C53 !important }` specificity cao hơn `.p-dropdown-status`, nên `valueTemplate` của pill Trạng thái trong `task-dialog.tsx` bắt buộc bọc chữ trong `<span className="text-white ...">` để nhãn `Đã hủy` trên nền `#64748b` không bị chìm màu; (2) `task-dialog.tsx` hiện dùng guard `if (task && isDifferentTask)` khi sync props — khi lưu chuyển sang `IN_PROGRESS` để auto-fill `startDate`, cần sync lại `startDateLocal` từ response/task mới nếu client vừa để trống, tránh giữ giá trị rỗng cũ; (3) `src/app/projects/[projectId]/reports/page.tsx` hiện gán `STATUS_COLORS.BACKLOG = "#64748b"` cần đổi về `#94a3b8` để không trùng màu `CANCELLED`.
- next_inputs: `docs/design/UI-UX-task-lifecycle-updates.md` (toàn bộ Mục 2, 4, 5 và Checklist Hand-off Mục 6) kết hợp với `docs/specs/AC-task-lifecycle-updates.md` cho Tech Lead (Bước 1.6) & Senior Developer (Bước 2.1).

## Commit
- Hash: cập nhật ở commit hoàn tất Bước 1.3
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
