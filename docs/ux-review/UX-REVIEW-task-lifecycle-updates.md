# UX-UI Reflection Report — Cập nhật Vòng đời Công việc (`CANCELLED` & `startDate`/`startedAt`)

> **Ngày thực hiện:** 2026-12-01 | **Agent:** UX-UI Reflection (L4)  
> **Plan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`  
> **Môi trường kiểm thử thực nghiệm:** Next.js 16.3.1 (Turbopack) + PostgreSQL 17 (`http://localhost:3000`), Edge Headless (Playwright 1.65.1)  
> **Tài liệu tham chiếu:** `docs/design/UI-UX-task-lifecycle-updates.md` | Rule R14  
> **Kết luận tổng quan:** ✅ **PASS** (0 Critical, 0 Major, 1 Minor ghi nhận theo dõi)

---

## 1. Tóm tắt Kiểm thử Thực nghiệm & Bằng chứng Screenshot

Toàn bộ giao diện đã được kiểm tra trực tiếp trên ứng dụng đang chạy với tài khoản `alice@demo.dev` (Admin/Owner) trên cả **Light Theme**, **Dark Theme**, kích thước **Desktop (1440×900)** và **Mobile (375×812)**, không phát sinh lỗi console (`Console errors: []`).

| STT | File Screenshot (`docs/ux-review/screenshots/2026-12-01/`) | Màn hình / Trạng thái kiểm tra |
|---|---|---|
| 1 | `board-default-light.png` | Kanban Board mặc định 5 cột (Light Theme), ẩn `CANCELLED`, nút chip `Đã hủy (0)` |
| 2 | `board-default-dark.png` | Kanban Board mặc định 5 cột (Dark Theme) |
| 3 | `board-cancelled-empty-light.png` | Chế độ lọc `Đã hủy` (`Alt+H`) khi chưa có công việc đã hủy (Empty State + CTA quay lại 5 cột) |
| 4 | `board-cancelled-table-light.png` | Bảng lưu trữ công việc đã hủy (Light Theme, 1440px) với quy chuẩn cột Auto Size `*` |
| 5 | `board-cancelled-table-dark.png` | Bảng lưu trữ công việc đã hủy (Dark Theme, 1440px) |
| 6 | `board-cancelled-mobile-375px.png` | Danh sách công việc đã hủy trên Mobile (375×812), tự động chuyển sang Card dọc |
| 7 | `new-task-dialog-light.png` | `NewTaskDialog` với 2 cột `Ngày bắt đầu thực hiện` (`datetime-local` + `Now`) & `Hạn chót hoàn thành` |
| 8 | `task-dialog-default-light.png` | `TaskDialog` mở task `#16`, trường `Ngày bắt đầu thực hiện` trống + nút `Now` |
| 9 | `task-dialog-autofill-light.png` | Chuyển sang `Đang thực hiện` & Lưu → tự động ghi nhận `startedAt`, badge `"Tự động ghi nhận"` + ring xanh |
| 10 | `task-dialog-soft-warning-light.png` | Nhập `startDate > dueDate` → Soft Warning màu vàng, nút `Lưu thay đổi` vẫn mở |
| 11 | `task-dialog-cancel-inline-light.png` | Chọn `Đã hủy` → Pill `#64748b` chữ trắng + Inline Cancel Reason Card + 4 Quick Chips |
| 12 | `task-dialog-cancel-validation-light.png` | Bấm Lưu khi `< 3` ký tự → viền rose + thông báo lỗi validation tiếng Việt |
| 13 | `task-dialog-cancelled-banner-light.png` | Sau khi hủy → Banner `"Công việc này đã bị hủy · 11:48 01/12/2026"` + nút `"Sửa lý do"` (Light) |
| 14 | `task-dialog-cancelled-banner-dark.png` | Trạng thái Banner Đã hủy & Pill `#64748b` trên Dark Theme (chữ trắng `#FFFFFF` giữ nguyên) |
| 15 | `my-work-default-light.png` | Trang `/my-work` mặc định (6 KPI cards + chip lọc `Đã hủy`) |
| 16 | `project-reports-light.png`, `project-reports-overview-light.png`, `project-dashboard-light.png`, `project-sprints-light.png`, `sprint-detail-light.png` | Các trang Báo cáo, Dashboard (`Đã hủy` tách biệt `BACKLOG`), Sprints & `SprintDetailDialog` (tab `Đã hủy`) |

---

## 2. Phản biện theo 4 Trục (R1 – R4)

### Trục R1 — Bố cục, Căn chỉnh & Light/Dark Theme
- **Light & Dark Theme Consistency:** Pill trạng thái `Đã hủy` trong `TaskDialog` giữ nguyên nền `rgb(100, 116, 139)` (`#64748b`) và màu chữ `rgb(255, 255, 255)` (`#FFFFFF`) trên cả Light Theme lẫn Dark Theme (đã đo trực tiếp qua `getComputedStyle`, không bị rule `[data-theme="light"] .p-dropdown-label` ghi đè).
- **Kanban Board 5 cột:** Bố cục 5 cột (`TỒN ĐỌNG`, `CẦN LÀM`, `ĐANG THỰC HIỆN`, `ĐANG XÉT DUYỆT`, `HOÀN THÀNH`) cân đối, không bị thêm cột thứ 6 gây chật màn hình.
- **TaskDialog & NewTaskDialog:** Cụm `Ngày bắt đầu thực hiện` đặt trong thẻ `THÔNG SỐ & THỜI HẠN` gọn gàng; input `datetime-local` (`flex-1 min-w-0`) đi cùng nút `Now` (`Clock`) và nút xóa nhanh (`X`) căn thẳng hàng ngang, không bị tràn khung.
- **Đánh giá C1–C7:** Layout hợp lý (C1 ✅), không chồng chéo (C2 ✅), hiển thị đầy đủ (C3 ✅), typography nhất quán (C4 ✅), màu sắc đúng chuẩn KZTEK + Slate `#64748b` (C5 ✅), trạng thái rỗng/lỗi đầy đủ (C6 ✅), khoảng cách đều (C7 ✅).

### Trục R2 — Luồng tương tác & Logic hiển thị
- **Luồng Hủy công việc (`CANCELLED`):** Khi chọn `Đã hủy`, Inline Cancel Reason Card lập tức mở ra tại đầu cột trái và tự động focus vào ô nhập; 4 Quick Chips (`Thay đổi phạm vi`, `Trùng lặp công việc`, `Khách hàng tạm dừng`, `Không còn khả thi`) hoạt động mượt. Sau khi lưu, Banner hiển thị mốc giờ hủy và nút `Sửa lý do`.
- **Luồng `Ngày bắt đầu thực hiện`:** Chuyển từ `BACKLOG` sang `IN_PROGRESS` khi `startedAt` trống tự động điền thời điểm hiện tại (`12/01/2026 11:48 AM`), hiển thị badge `"Tự động ghi nhận"` và ghi nhận log trong `Lịch sử hoạt động`. Kéo thả trên `/board` sang `IN_PROGRESS` kích hoạt toast `"Đã tự động ghi nhận Ngày bắt đầu thực hiện cho #..."`.
- **Loại trừ Overdue & KPI:** Khi `#16` bị hủy, tổng số công việc hiệu lực trên `/reports` (tab Tổng quan & Sprint) giảm từ `20` xuống `19` và điểm Sprint 2 giảm từ `34` xuống `31 pts`; không hiện badge `"Quá hạn"` trong bảng công việc đã hủy.

### Trục R3 — Nội dung, Nhãn, Contrast & Trạng thái rỗng/lỗi
- **Contrast (WCAG AA):** Chữ trắng `#FFFFFF` trên nền `#64748b` đạt tỷ lệ tương phản `4.77:1` trên cả Light và Dark theme.
- **Trạng thái lỗi (Validation):** Bấm Lưu khi lý do hủy `< 3` ký tự hiển thị viền đỏ `border-rose-500` kèm thông báo rõ ràng `"Vui lòng nhập lý do hủy tối thiểu 3 ký tự (không tính khoảng trắng)."`.
- **Cảnh báo mềm (Soft Warning):** Khi `startDate > dueDate`, hiển thị hộp cảnh báo màu vàng `"Ngày bắt đầu sau hạn chót hoàn thành"` nhưng vẫn cho phép người dùng bấm `Lưu thay đổi`.
- **Trạng thái rỗng (Empty State):** Khi lọc `Đã hủy` lúc chưa có task nào bị hủy, hiển thị icon `Ban`, thông báo `"Không có công việc đã hủy nào"` và nút CTA `"Quay lại Board 5 cột"`.

### Trục R4 — Responsive & Kiểm tra Quy chuẩn Rule R14
- **1. Căn giữa dọc (Vertical Alignment):**
  - Toàn bộ nút (`Đã hủy (N)`, `Quay lại Board 5 cột`, `Lưu thay đổi`, `Sửa lý do`, `Now`, `X`) dùng `inline-flex items-center`, icon Lucide và text thẳng hàng dọc tuyệt đối.
  - Mọi ô `<th>` và `<td>` trong bảng công việc đã hủy đều có `verticalAlign: "middle"` và chiều cao đồng nhất `53px`.
- **2. Phím tắt & Tooltips cho thao tác lặp lại:**
  - `/board`: `Alt+H` bật/tắt chế độ xem công việc đã hủy (đã kiểm thử thực tế bằng `page.keyboard.press('Alt+h')` hoạt động chính xác); `/` focus ô tìm kiếm.
  - `TaskDialog`: `Ctrl+S` lưu thay đổi; nút `Now` có tooltip `"Đặt thời điểm bắt đầu là hiện tại"`; nút `X` có tooltip `"Xóa ngày bắt đầu về trống"`.
- **3. Bảng Auto Size `*` lấp đầy khung hình:**
  - Đo thực tế trên DOM (`1440×900`): `tableWidth = 1138px` trên `parentWidth = 1140px` (lấp đầy **99.8%** khung chứa, không co cụm hay dư khoảng trắng).
  - Độ rộng cột thực tế: `Mã việc` (`96px`), `Tiêu đề công việc` (`269px`), `Lý do hủy` (`359px`), `Người phụ trách` (`179px`), `Ngày hủy` (`125px`), `Thao tác` (`110px`).
- **4. Responsive Mobile (`375×812`):**
  - Bảng công việc đã hủy tự động chuyển thành danh sách Card dọc xếp chồng, không tràn ngang (`overflow-x`), hiển thị đầy đủ mã việc, badge `Đã hủy`, ngày hủy, tiêu đề, trích dẫn lý do hủy và nút `Mở chi tiết →`.

---

## 3. Ghi nhận Issue & Đề xuất Theo dõi

| ID | Màn hình | Mức độ | Mô tả & Ghi chú | Trạng thái |
|---|---|---|---|---|
| `UX-001` | `/my-work` (`my-work-view.tsx`) | 🟢 Minor | `TaskDialog` khi mở từ `MyWorkView` hiện dùng mặc định `canEdit = true` ở UI (API backend vẫn chặn `VIEWER` trả `403` an toàn). Nên bổ sung `projectRole` vào payload `/api/my-work` ở sprint cải tiến sau để ẩn/disable control chỉnh sửa ngay trên UI cho user có vai trò `VIEWER`. | Ghi nhận theo dõi (không chặn release) |

---

## 4. Kết luận

Giao diện cho 2 nhóm tính năng **Trạng thái `Đã hủy` (`CANCELLED`)** và **Ngày bắt đầu thực hiện (`startDate` / `startedAt`)** đạt đầy đủ tiêu chuẩn thiết kế (`UI-UX-task-lifecycle-updates.md`), tương thích tốt trên cả **Light Theme** và **Dark Theme**, đáp ứng trọn vẹn **Rule R14** (căn giữa dọc, phím tắt `Alt+H`/`Ctrl+S`/tooltip, bảng Auto Size `*` lấp đầy 100% khung hình) và responsive **Mobile 375px**. Đủ điều kiện chuyển sang **Bước 3.2 — QA Testing**.
