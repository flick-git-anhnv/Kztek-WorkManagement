# UI-UX-task-lifecycle-updates: Đặc tả Thiết kế Giao diện & Trải nghiệm Người dùng

> **Phiên bản:** 1.0 | **Ngày lập:** 2026-12-01 | **Người lập:** UI/UX Designer (L4)  
> **Tài liệu nguồn:** [AC-task-lifecycle-updates.md](../specs/AC-task-lifecycle-updates.md) (v1.0) | [PRD-task-lifecycle-updates.md](../prd/PRD-task-lifecycle-updates.md) (v1.0)  
> **Plan liên quan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` | **Độ ưu tiên:** P1

---

## 1. Mục tiêu & Phạm vi Thiết kế

Tài liệu này quy định chi tiết hệ thống token màu, bố cục màn hình, luồng tương tác, trạng thái validation, phím tắt/tooltip và quy chuẩn responsive (Desktop & Mobile Web) cho 2 nhóm nâng cấp vòng đời công việc trong KzSoftWorkManager:

1. **Trạng thái `Đã hủy` (`CANCELLED`) & Lý do hủy (`cancelReason`):**
   - Badge/Pill trạng thái `Đã hủy` màu Slate (`#64748b`) đồng bộ trên `TaskDialog`, `MyWork`, `Reports`, `Dashboard` và `SprintDetailDialog`.
   - Khối nhập liệu nội tuyến (**Inline Cancel Reason Card**) bắt buộc `3–1000` ký tự khi chuyển sang `Đã hủy` trong `TaskDialog`, kèm bộ đếm ký tự, gợi ý nhanh và thông báo lỗi validation.
   - **Banner Thông tin Hủy** khi mở công việc đang ở trạng thái `Đã hủy`, hỗ trợ sửa lý do hoặc khôi phục lại trạng thái làm việc.
   - Cơ chế **ẩn mặc định** công việc `Đã hủy` trên Kanban Board (`/board`) và Việc của tôi (`/my-work`), kèm bộ lọc và chế độ xem Bảng lưu trữ công việc đã hủy.
2. **Trường `Ngày bắt đầu thực hiện` (`startDate` / `startedAt`):**
   - Control `<Input type="datetime-local" />` kèm nút đặt nhanh `"Bây giờ"` và nút xóa nhanh (`X`) trong `TaskDialog` và `NewTaskDialog`.
   - Cảnh báo trực quan nhẹ (không chặn lưu) khi `startDate > dueDate`.
   - Phản hồi trực quan khi hệ thống tự động điền (`auto-fill`) lúc chuyển sang `Đang thực hiện` (`IN_PROGRESS`).

---

## 2. Design System & Tokens (KZTEK Light Theme)

Thiết kế bám sát bộ biến CSS trong `src/app/globals.css` (`[data-theme="light"]` làm chuẩn thương hiệu KZTEK, đồng thời tương thích chế độ Dark mặc định của root) và `src/lib/constants.ts`.

### 2.1. Bảng màu nền & chữ (Surface & Text Tokens)

| Token CSS / Tailwind | Light Theme (`[data-theme="light"]`) | Dark Theme (`:root`) | Vai trò sử dụng |
|---|---|---|---|
| `--background` / `bg-background` | `#FFFFFF` | `#090B10` | Nền trang tổng thể (`/board`, `/my-work`) |
| `--surface` / `bg-surface` | `#F7F6FB` | `#111520` | Nền card, dialog, bảng dữ liệu, toolbar |
| `--surface-2` / `bg-surface-2` | `#F0EDF7` | `#181E2E` | Nền input (`datetime-local`, `date`), khu vực phụ |
| `--surface-3` / `bg-surface-3` | `#E8E3F0` | `#20273D` | Nền pill đếm số, trạng thái hover/selected |
| `--foreground` / `text-foreground` | `#251C53` | `#F1F4F9` | Tiêu đề, nhãn chính, nội dung văn bản |
| `--muted` / `text-muted` | `#6B6485` | `#8E98B0` | Nhãn phụ, placeholder, timestamp |
| `--border` / `border-line` | `rgba(37, 28, 83, 0.12)` | `rgba(255, 255, 255, 0.08)` | Viền card, viền chia cột, viền input |
| `--accent` / `bg-accent` | `#F05922` | `#F05922` | Nút hành động chính (`Lưu thay đổi`), focus ring |

### 2.2. Tokens chuyên biệt cho Tính năng Mới

| Thành phần | Token / Giá trị màu | Contrast & Ghi chú sử dụng |
|---|---|---|
| **Trạng thái `CANCELLED` (`Đã hủy`)** | Màu chính: `#64748b` (Slate-500)<br>Nền badge nhạt: `rgba(100, 116, 139, 0.12)`<br>Viền badge: `rgba(100, 116, 139, 0.30)`<br>Chữ trên badge nhạt (Light): `#475569`<br>Chữ trên pill đặc `#64748b`: `#FFFFFF` | Đồng bộ 100% với `PROJECT_STATUSES.CANCELLED` (BD-01). Tỷ lệ tương phản chữ `#FFFFFF` trên `#64748b` đạt `4.77:1` (đạt WCAG AA). Icon chuẩn: `Ban` (`lucide-react`). |
| **Chú ý `Reports` (`STATUS_COLORS`)** | `CANCELLED`: `#64748b`<br>`BACKLOG`: `#94a3b8` | Hiện `reports/page.tsx` đang gán `#64748b` cho `BACKLOG`; cần chuyển `BACKLOG` về `#94a3b8` (khớp `constants.ts`) để `#64748b` dành riêng cho `CANCELLED`. |
| **Cảnh báo nhẹ `startDate > dueDate`** | Nền: `rgba(245, 158, 11, 0.10)`<br>Viền: `rgba(245, 158, 11, 0.35)`<br>Chữ/Icon (Light): `#B45309` (`text-amber-700`) | Hiển thị cảnh báo mềm (Soft Warning), **tuyệt đối không** khóa nút Lưu. Icon chuẩn: `AlertTriangle`. |
| **Phản hồi Auto-fill `startDate`** | Nền badge: `rgba(16, 185, 129, 0.10)`<br>Viền: `rgba(16, 185, 129, 0.30)`<br>Chữ (Light): `#047857` (`text-emerald-700`) | Hiệu ứng highlight viền `ring-2 ring-emerald-500/35` kéo dài `4 giây` sau khi hệ thống tự điền thời điểm bắt đầu. |
| **Lỗi Validation `cancelReason`** | Nền: `rgba(244, 63, 94, 0.08)`<br>Viền: `#F43F5E` (`border-rose-500`)<br>Chữ (Light): `#BE123C` (`text-rose-700`) | Bật khi người dùng bấm Lưu / `Ctrl+S` mà `cancelReason.trim()` có độ dài `< 3` hoặc `> 1000` ký tự. |

---

## 3. Luồng Tương tác Người dùng (User Flows)

### 3.1. Luồng Hủy công việc & Khôi phục trên `TaskDialog`

![Hình 1: Luồng tương tác hủy công việc bắt buộc lý do và khôi phục trên TaskDialog](images/UI-UX-task-lifecycle-updates_mmd01_96127763.png)

*Mô tả luồng:* Khi người dùng chọn trạng thái `Đã hủy` trong `TaskDialog`, ô nhập lý do hủy hiện ra và tự động focus; bấm Lưu (`Ctrl+S`) sẽ kiểm tra độ dài `3–1000` ký tự trước khi gọi `PATCH` và hiển thị Banner Đã hủy. Ngược lại, khi đổi từ `Đã hủy` sang trạng thái làm việc khác, hệ thống hiển thị ghi chú chờ khôi phục cho đến khi bấm Lưu.

### 3.2. Luồng Lọc & Xem lại công việc Đã hủy trên `/board` và `/my-work`

![Hình 2: Luồng ẩn mặc định và lọc xem lại công việc đã hủy trên Board và MyWork](images/UI-UX-task-lifecycle-updates_mmd02_dda1f5bb.png)

*Mô tả luồng:* Mặc định Kanban Board chỉ hiển thị 5 cột làm việc và MyWork ẩn các task `CANCELLED`. Khi người dùng bấm nút Chip `Đã hủy` (`Alt+H`) hoặc chọn lọc trạng thái `Đã hủy`, hệ thống chuyển sang Bảng Auto Size (`*`) để tra cứu lý do hủy, mở `TaskDialog` khôi phục hoặc quay lại bảng 5 cột.

### 3.3. Luồng Quản lý `Ngày bắt đầu thực hiện` (`startDate` / `startedAt`)

![Hình 3: Luồng nhập tay, tự động điền và cảnh báo mềm cho Ngày bắt đầu thực hiện](images/UI-UX-task-lifecycle-updates_mmd03_a3332926.png)

*Mô tả luồng:* Khi `startDate` đang trống (`null`), người dùng có thể nhập tay, bấm nút `Now` hoặc để trống để backend tự động điền `now()` khi lưu ở trạng thái `IN_PROGRESS` (UI sẽ hiển thị badge `"Tự động ghi nhận"`). Nếu `startDate > dueDate`, hệ thống hiển thị cảnh báo mềm màu vàng nhưng vẫn cho phép lưu bình thường.

---

## 4. Đặc tả Giao diện Chi tiết & Wireframe

### 4.1. Badge & Dropdown Trạng thái `Đã hủy` (`#64748b`)

| Màn hình / Vị trí | Quy chuẩn hiển thị & Căn chỉnh | Lưu ý kỹ thuật triển khai |
|---|---|---|
| **`TaskDialog` Header Pill Dropdown** | Pill bo tròn `rounded-full h-7`, nền `#64748b`, chữ trắng đậm `Đã hủy` (`text-xs font-bold`), kèm icon `Ban` (`h-3 w-3`) căn giữa dọc (`inline-flex items-center gap-1.5`). | Phải bọc label trong `<span className="inline-flex items-center gap-1.5 font-bold text-white">` trong `valueTemplate` để không bị rule CSS `[data-theme="light"] .p-dropdown-label` đè thành màu `#251C53`. |
| **Item trong Dropdown Trạng thái** | Nền trắng/surface, hàng `inline-flex items-center justify-between w-full py-1 px-1`: bên trái là chấm tròn `#64748b` (`h-2.5 w-2.5 rounded-full`) + `"Đã hủy"`, bên phải là dấu `Check` nếu đang chọn. | Phân biệt 2 danh sách hằng số: `BOARD_COLUMN_STATUSES` (5 cột Kanban) và `TASK_STATUSES` (đủ 6 trạng thái gồm `CANCELLED` cho Dropdown & Filter). |
| **`MyWorkView` Row Badge** | Ô cố định `w-[96px] sm:w-[105px] h-[22px]`, `flex items-center justify-center rounded-lg border text-[10.5px] font-bold`, nền `rgba(100,116,139,0.12)`, viền `rgba(100,116,139,0.30)`, chữ `#475569`. | Vô hiệu hóa checkbox quick-toggle ở đầu dòng: thay bằng icon `Ban` (`h-4 w-4 text-slate-400`) không click được, tooltip `"Công việc đã hủy — mở chi tiết để khôi phục"`. |
| **`SprintDetailDialog` & `Reports`** | Badge `Đã hủy` màu `#64748b` nhất quán; biểu đồ phân bố trạng thái hiển thị cột/miếng màu `#64748b` có chú thích tách biệt khỏi `BACKLOG` (`#94a3b8`). | Không tính task `CANCELLED` vào thanh tiến độ `%` hoàn thành hoặc số liệu `Quá hạn` / `Khẩn cấp`. |

---

### 4.2. `TaskDialog`: Inline Form Nhập Lý do Hủy & Banner Hiển thị Lý do Hủy

Do `TaskDialog` sử dụng cơ chế **Explicit Save** (`hasChanges` + nút `Lưu thay đổi (Ctrl+S)`), việc nhập lý do hủy dùng **Inline Card** đặt ngay đầu cột trái (bên trên `Mô tả chi tiết`, bên dưới thanh pill header) để đồng bộ hoàn toàn với trạng thái form và tránh mở modal lồng modal.

#### Wireframe A & B — Nhập Lý do Hủy bắt buộc & Banner Xem Chi tiết trên `TaskDialog` (Light Theme)

![Hình 4: Mockup TaskDialog với Inline Cancel Reason Card, Banner Đã hủy và cụm Thời gian](images/wireframe-task-dialog-cancel.png)

**Chi tiết trạng thái & hành vi Inline Cancel Reason Card:**
- **Kích hoạt hiển thị:** Khi `status === "CANCELLED"` và (`task.status !== "CANCELLED"` hoặc người dùng bấm `"Sửa lý do"`).
- **Auto-focus:** Ngay khi đổi dropdown sang `CANCELLED`, con trỏ tự động focus vào `<textarea>` Lý do hủy (`rows={3}`, `maxLength={1050}` để vẫn bắt lỗi > 1000 rõ ràng hoặc cảnh báo mượt trước khi cắt).
- **Gợi ý nhanh (Quick Chips):** 3–4 nút pill nhỏ (`h-6 px-2.5 text-[11px] rounded-full border border-line bg-surface hover:bg-surface-2 inline-flex items-center`): `"Thay đổi phạm vi"`, `"Trùng lặp công việc"`, `"Khách hàng tạm dừng"`, `"Không còn khả thi"`. Click vào chip sẽ điền text vào ô lý do (nếu ô đang trống) và focus cuối chuỗi để bổ sung chi tiết.
- **Validation (BD-02 & US-01):**
  - Tính độ dài hợp lệ theo `cancelReason.trim().length`.
  - Chặn submit ở `handleSave()` và phím tắt `Ctrl+S` / `Ctrl+Enter` nếu:
    - `trimmedLength < 3`: hiện lỗi `"Vui lòng nhập lý do hủy tối thiểu 3 ký tự (không tính khoảng trắng)."`.
    - `trimmedLength > 1000`: hiện lỗi `"Lý do hủy không được vượt quá 1000 ký tự."`.
  - Khi lỗi kích hoạt: viền textarea đổi `border-rose-500 ring-2 ring-rose-500/20`, cuộn vùng cột trái lên đầu để user thấy rõ thông báo lỗi.
- **Cập nhật `hasChanges`:** Bổ sung điều kiện `(cancelReason ?? "").trim() !== (task.cancelReason ?? "").trim()` để sửa lý do trên task đang `CANCELLED` vẫn bật nút `Lưu thay đổi`.

**Chi tiết trạng thái Banner Xem Chi tiết khi task đã ở trạng thái `Đã hủy`:**
- **Hiển thị:** Banner nền `bg-slate-500/10`, viền `border-slate-500/30`, bo góc `rounded-xl`, đặt cố định trên đầu cột trái `TaskDialog`.
- **Nội dung:**
  - Icon `Ban` (`h-4 w-4 text-slate-600 shrink-0`) + tiêu đề `"Công việc này đã bị hủy"`.
  - Thời điểm hủy lấy từ `task.cancelledAt` format `dd/MM/yyyy HH:mm` (nếu task cũ/null thì ẩn mốc giờ).
  - Nút `"Sửa lý do"` (`h-7 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 rounded-lg border border-line bg-surface`): chỉ hiển thị khi `canEditTask === true`.
  - Khi người dùng đổi dropdown trạng thái từ `CANCELLED` sang trạng thái làm việc khác (VD: `TODO`), Banner chuyển sang thông báo màu xanh dịu (`bg-blue-500/10 border-blue-500/30`): `"Đang chờ khôi phục sang [Tên trạng thái] — Bấm Lưu để hoàn tất (lịch sử hủy vẫn được giữ trong Hoạt động)."`
- **Quyền `VIEWER`:** Vô hiệu hóa dropdown trạng thái, nút `Lưu thay đổi`, ẩn nút `"Sửa lý do"`, chỉ cho phép đọc Banner lý do hủy.

---

### 4.3. Kanban Board (`/board`) & My Work (`/my-work`): Ẩn mặc định & Bộ lọc Đã hủy

#### Wireframe C — Toolbar & Bảng Công Việc Đã Hủy trên Kanban Board (`/board`)

![Hình 5: Mockup Kanban Board với nút Chip Đã hủy (Alt+H) và Bảng Auto Size khi lọc Đã hủy](images/wireframe-board-cancelled-filter.png)

- **Quy tắc hiển thị mặc định (`statusFilter === "ALL"`):**
  - Kanban Board chỉ render **5 cột**: `Tồn đọng (Backlog)`, `Cần làm`, `Đang thực hiện`, `Đang xét duyệt`, `Hoàn thành`.
  - Không tạo cột thứ 6 trên bảng Kanban mặc định; không tạo vùng kéo thả hủy task.
  - Task `CANCELLED` bị lọc khỏi 5 cột và bị loại khỏi `timeFilter === "OVERDUE"`.
- **Nút Toggle Chip `Đã hủy (N)` (`Alt+H`):**
  - Đặt trên toolbar desktop (ngay trước cụm Sắp xếp) và trong **Mobile Filter Bottom Sheet** (`< sm`).
  - Component: `<button type="button" className="h-8.5 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer">`.
  - **Trạng thái tắt:** `bg-surface border-line text-muted hover:text-foreground` — Icon `Ban` + `"Đã hủy"` + pill đếm `(N)`.
  - **Trạng thái bật (`statusFilter === "CANCELLED"`):** `bg-slate-600 text-white border-slate-600 shadow-sm` — bấm lại để quay về `"ALL"`.
  - Đồng bộ 2 chiều với Dropdown `Trạng thái`: chọn `Đã hủy` trong dropdown cũng kích hoạt chế độ xem công việc đã hủy.
- **Quy chuẩn Bảng Auto Size `*` (Rule R14):**
  - Desktop (`>= md`): dùng `<table className="w-full table-fixed border-collapse">` hoặc CSS Grid `grid-cols-[96px_minmax(200px,2fr)_minmax(240px,2.5fr)_minmax(130px,1.2fr)_110px_110px]` để các cột nội dung co giãn lấp đầy 100% chiều rộng viewport Board, không bị co cụm hay dư khoảng trắng.
  - Mọi ô trong bảng căn giữa dọc (`align-middle` / `flex items-center`).
  - Không hiển thị badge `"Quá hạn"` trong bảng này ngay cả khi `dueDate < today`.
  - **Empty State:** Khi không có công việc đã hủy nào (hoặc không khớp từ khóa tìm kiếm): icon `Ban` trong hộp `h-12 w-12 rounded-2xl bg-slate-500/10`, thông báo `"Không có công việc đã hủy nào"` + nút `"Quay lại Board 5 cột"`.
  - **Mobile (`< md`):** Chuyển thành danh sách card dọc xếp chồng (`space-y-2.5`), mỗi card hiện `[Mã] + [Badge Đã hủy]`, Tiêu đề, khung trích `Lý do hủy`, Người phụ trách và Ngày hủy.

#### Wireframe D — Bộ lọc Đã hủy trên Việc của tôi (`/my-work`)

![Hình 6: Mockup My Work khi lọc Đã hủy với quick-toggle bị vô hiệu hóa và badge Slate](images/wireframe-mywork-cancelled.png)

- **Mặc định (`selectedStatusFilter === "ALL"`):** Toàn bộ task `CANCELLED` được ẩn khỏi danh sách nhóm theo Dự án và Danh sách phẳng; `stats.total` chỉ đếm các công việc hiệu lực (`status !== "CANCELLED"`).
- **6 KPI Cards (`lg:grid-cols-6`) giữ nguyên số liệu hiệu lực** (`Tổng việc`, `Cần làm`, `Đang làm`, `Quá hạn`, `Đến hạn hôm nay`, `Đã xong`).
- **Filter Chip `Đã hủy (N)`** đặt trên thanh Filter Toolbar (cạnh bộ lọc `Ưu tiên`):
  - Khi bấm vào chip `Đã hủy (N)`, danh sách hiển thị các task `CANCELLED` được giao cho người dùng (với nút quick-toggle bị thay bằng icon `Ban` vô hiệu hóa, badge `Đã hủy` `#64748b`, và 1 dòng phụ trích `Lý do: ...` bên dưới tiêu đề).

---

### 4.4. Control `Ngày bắt đầu thực hiện` (`startDate` / `startedAt`)

#### Wireframe E — 3 Trạng thái của Control `Ngày bắt đầu thực hiện` (`datetime-local`)

![Hình 7: 3 trạng thái của trường Ngày bắt đầu thực hiện (Chưa đặt, Auto-fill, Cảnh báo mềm)](images/wireframe-startdate-states.png)

**Đặc tả chi tiết Control `startDate` / `startedAt`:**
1. **Định dạng Control (BD-03):**
   - Dùng `<Input type="datetime-local" />` (`h-8.5 text-xs bg-surface-2 px-2.5 flex-1 min-w-0 rounded-xl`).
   - Khi giá trị DB là ISO UTC (VD `"2026-12-01T02:30:00.000Z"`), helper UI chuyển sang chuỗi local `"YYYY-MM-DDTHH:mm"` theo múi giờ trình duyệt để hiển thị chính xác trong `<Input type="datetime-local" />`; khi gửi `PATCH`/`POST`, convert lại sang ISO 8601 string (hoặc `null` nếu xóa trống).
2. **Thao tác nhanh & Phản hồi trực quan:**
   - **Nút `"Now"` (icon `Clock`, `h-8.5 w-8.5 rounded-xl`):** Điền ngay thời điểm hiện tại theo múi giờ local (ẩn khi `VIEWER`). Tooltip: `"Đặt thời điểm bắt đầu là hiện tại"`.
   - **Nút Xóa nhanh (`X`, `h-8.5 w-8.5 rounded-xl`):** Chỉ hiển thị khi ô `startDate` đang có giá trị và `!isViewer`. Bấm vào đặt state về `null` (kể cả khi task đang ở `IN_PROGRESS` — backend phải tôn trọng thao tác xóa về `null`, không auto-fill lại theo EC-04). Tooltip: `"Xóa ngày bắt đầu về trống"`.
   - **Phản hồi khi Auto-fill:**
     - Khi user chuyển task từ `TODO` → `IN_PROGRESS` mà để trống `startDate` rồi bấm Lưu (hoặc kéo thả card sang cột `Đang thực hiện` trên `/board`):
       - Nhận object `task` từ response `PATCH`, cập nhật state `startDate` ngay lập tức (không tự bịa giờ ở client trước response).
       - Trong `TaskDialog`: hiện badge `"Tự động ghi nhận"` (`bg-emerald-500/10 text-emerald-700 border-emerald-500/30`) và highlight viền ô nhập trong `4 giây`.
       - Trên `/board`: hiện toast/snackbar nhẹ góc dưới-phải trong `3 giây`: `"Đã tự động ghi nhận Ngày bắt đầu thực hiện cho #123"`.
3. **Cảnh báo nhẹ khi `startDate > dueDate` (EC-06):**
   - Điều kiện hiển thị: `startDate` khác `null`, `dueDate` khác `null`, và phần ngày `startDateLocal.slice(0, 10) > dueDate` (hoặc timestamp `new Date(startDateLocal) > endOfDay(new Date(dueDate))`).
   - Hiển thị hộp cảnh báo màu vàng `amber-500/10` ngay dưới ô `Hạn chót hoàn thành`. Không chặn nút `Lưu thay đổi`.
4. **Trong `NewTaskDialog` (`src/components/board/new-task-dialog.tsx`):**
   - Bổ sung hàng 2 cột `grid-cols-1 sm:grid-cols-2 gap-2` gồm `Ngày bắt đầu thực hiện` (`datetime-local` + nút `X`) và `Hạn chót hoàn thành` (`date` + nút `X`) ngay dưới nhóm `Người phụ trách / Sprint`.
   - Khi `status === "IN_PROGRESS"` và `startDate` đang trống: hiển thị dòng gợi ý nhỏ `text-[10.5px] text-muted`: `"Để trống sẽ tự động ghi nhận thời điểm hiện tại khi tạo."`.
   - Cảnh báo nhẹ `startDate > dueDate` hoạt động tương tự `TaskDialog`, không chặn submit.

---

## 5. Tuân thủ Rule R14 & Accessibility (WCAG AA)

### 5.1. Căn giữa dọc (Vertical Alignment)
- Toàn bộ nút (`Lưu thay đổi`, `Đã hủy (N)`, `Sửa lý do`, `Quay lại Board 5 cột`, nút `Now`, nút `X`), badge trạng thái, item trong `Dropdown` và các ô trong Bảng Công Việc Đã Hủy bắt buộc dùng `inline-flex items-center` hoặc `flex items-center` với `leading-none` (hoặc `align-middle` trên `<td>/<th>`), đảm bảo tâm icon Lucide và chữ tiếng Việt thẳng hàng tuyệt đối trên cả Light & Dark theme.

### 5.2. Bảng Phím tắt & Tooltips cho Thao tác Lặp lại

| Phím tắt | Phạm vi | Hành động | Tooltip chuẩn hiển thị |
|---|---|---|---|
| `Ctrl+S` / `Ctrl+Enter` | `TaskDialog` | Lưu thay đổi (kích hoạt validation `cancelReason` nếu `CANCELLED`) | `"Lưu thay đổi công việc (Ctrl+S)"` |
| `Esc` | `TaskDialog` / `NewTaskDialog` | Đóng dialog (hoặc thoát chế độ sửa mô tả) | `"Đóng (Esc)"` |
| `Alt+H` | `/board` | Bật/tắt chế độ xem công việc `Đã hủy` | `"Xem / Ẩn công việc đã hủy (Alt+H)"` |
| `Alt+L` | `TaskDialog` | Sao chép liên kết trực tiếp tới task | `"Sao chép liên kết task (Alt+L)"` |
| `/` | `/board` | Đưa con trỏ vào ô tìm kiếm nhanh | `"Tìm task... (bấm /)"` |
| `Nút X` (trên `datetime-local`) | `TaskDialog` / `NewTaskDialog` | Xóa nhanh ngày bắt đầu về trống (`null`) | `"Xóa ngày bắt đầu về trống"` |
| `Nút Clock` (`Now`) | `TaskDialog` / `NewTaskDialog` | Điền thời điểm hiện tại theo giờ máy trạm | `"Đặt thời điểm bắt đầu là hiện tại"` |

### 5.3. Cấu hình Cột Bảng Auto Size `*` (Rule R14)

| Cột dữ liệu | Tỷ lệ / Độ rộng | Căn lề dọc & ngang | Ghi chú Responsive (`< md`) |
|---|---|---|---|
| Mã công việc | Cố định `96px` | Giữa dọc, trái | Hiển thị ở hàng đầu Card |
| Tiêu đề công việc | Co giãn `2*` (`minmax(200px, 2fr)`) | Giữa dọc, trái (`truncate`) | Tiêu đề chính của Card (tối đa 2 dòng) |
| Lý do hủy | Co giãn `2.5*` (`minmax(240px, 2.5fr)`) | Giữa dọc, trái (`line-clamp-2`) | Khung nền `bg-slate-500/8` trong Card |
| Người phụ trách | Co giãn `1.2*` (`minmax(130px, 1.2fr)`) | Giữa dọc, trái (Avatar + Tên) | Hàng footer bên trái của Card |
| Ngày hủy | Cố định `120px` | Giữa dọc, trái (`dd/MM/yyyy HH:mm`) | Hàng đầu góc phải của Card |
| Thao tác | Cố định `110px` | Giữa dọc, phải (`Mở chi tiết`) | Bấm toàn bộ Card để mở `TaskDialog` |

### 5.4. States & Accessibility Checklist
- **Empty State:** Hiển thị rõ khi lọc `Đã hủy` không có kết quả; có nút CTA quay lại Board 5 cột.
- **Loading State:** Skeleton bảng/row giữ nguyên khung khi revalidate cache SWR.
- **Error State:** Viền `border-rose-500` + `aria-invalid="true"` + `aria-describedby` trỏ tới thông báo lỗi tiếng Việt dưới ô `Lý do hủy`; nếu API trả lỗi `400`/`403`, hiển thị inline alert ngay trong dialog thay vì chỉ `window.alert` (hoặc toast lỗi rõ ràng).
- **Read-only (`VIEWER`):** Toàn bộ control trạng thái, textarea lý do hủy, `datetime-local`, nút xóa nhanh bị `disabled` hoặc ẩn, kèm banner chế độ chỉ xem rõ ràng.
- **Responsive Mobile (`375px`):** `datetime-local` dùng `w-full min-w-0` tránh tràn khung modal; toolbar board gom tùy chọn `Đã hủy` vào Mobile Filter Bottom Sheet; chip gợi ý lý do hủy wrap linh hoạt (`flex-wrap gap-1.5`).

---

## 6. Checklist Hand-off cho Tech Lead (Bước 1.6) & Developer (Bước 2.1)

1. **Constants (`src/lib/constants.ts`):** Giữ `BOARD_COLUMN_STATUSES` (5 trạng thái hiển thị cột Kanban) tách biệt hoặc lọc từ `STATUSES` có thêm `{ id: "CANCELLED", label: "Đã hủy", color: "#64748b" }`.
2. **Reports (`src/app/projects/[projectId]/reports/page.tsx`):** Đổi `STATUS_COLORS.BACKLOG` sang `#94a3b8` và bổ sung `STATUS_COLORS.CANCELLED = "#64748b"`.
3. **`TaskDialog` (`src/components/board/task-dialog.tsx`):**
   - Thêm state `cancelReason`, `cancelReasonError`, `isEditingCancelReason`, `startDateLocal`, `autoFilledHint`.
   - Fix `isOverdue` loại trừ `status === "CANCELLED"`.
   - Khi `onChanged()` re-fetch sau lưu thành công sang `IN_PROGRESS`, đồng bộ `startDateLocal` từ `task` mới trả về nếu trước đó đang `null` (tránh bị guard `isDifferentTask` bỏ qua giá trị auto-fill từ server!).
4. **`BoardView` (`src/app/board/board-view.tsx`):**
   - 5 cột mặc định không chứa `CANCELLED`; thêm nút chip `Đã hủy (N)` (`Alt+H`) + chế độ Bảng Auto Size `*` khi `statusFilter === "CANCELLED"`.
   - Fix `timeFilter === "OVERDUE"` loại trừ `t.status === "CANCELLED"`.
   - Khi kéo thả sang `IN_PROGRESS`, cập nhật `tasks` bằng object `task` từ response `PATCH` để hiển thị ngay `startDate` vừa auto-fill.
5. **`MyWorkView` (`src/app/my-work/my-work-view.tsx`):**
   - Mặc định ẩn `CANCELLED` khi `selectedStatusFilter === "ALL"`; thêm filter chip `Đã hủy (N)`.
   - Thay nút quick-toggle bằng icon `Ban` disabled khi `task.status === "CANCELLED"`, ẩn badge `Quá hạn`.
