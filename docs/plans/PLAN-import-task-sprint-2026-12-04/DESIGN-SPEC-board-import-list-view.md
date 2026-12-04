---
doc: design-spec
for:
  - PLAN-import-task-sprint-2026-12-04
  - PLAN-board-list-view-bulk-edit-2026-12-04
branch: feature/board-import-list-view
author: des
created: 2026-12-04
status: ready-for-dev
---

# DESIGN SPEC: Board công việc: Import Sprint & Task + Chế độ Danh sách / Sửa hàng loạt

> Spec dùng chung cho 2 plan. Dev đọc mục 0 → 1 trước, sau đó mục 2 (Import) và mục 3 (Danh sách) có thể làm độc lập.
> Mọi tên Trạng thái / Ưu tiên / Loại lấy từ `src/lib/constants.ts`, **không tự viết lại chuỗi**.
> Giao diện dùng icon lucide + chữ; ký hiệu ✅⚠️❌ trong tài liệu này chỉ là chú thích, **không đưa emoji vào UI**.

---

## 0. Nền tảng: token, màu, kích thước

### 0.1 Theme của dự án
- Mặc định là **dark** (`:root`), light bật bằng `[data-theme="light"]` (`src/app/globals.css`). Tiền tố `dark:` của Tailwind **không hoạt động** với cơ chế này. Khi cần khác màu theo theme thì dùng CSS variable (ưu tiên), hoặc variant `[[data-theme=light]_&]:` như `ticket-list-view.tsx:433`.
- Token sẵn có dùng lại: `bg-background`, `bg-surface`, `bg-surface-2`, `bg-surface-3`, `border-line`, `border-line-strong`, `text-foreground`, `text-muted`, `text-muted-light`, `bg-accent`, `hover:bg-accent-hover`, `bg-accent-subtle`, `text-accent`.

### 0.2 Token MỚI cần thêm (1 lần, dùng cho cả 2 tính năng)
`tailwind.config.ts` → `theme.extend.colors`:
```ts
kz: {
  navy: "#251C53",      // thanh thao tác hàng loạt, header bảng Excel
  "navy-2": "#4A3F8C",
  lavender: "#B8B3D6",
  peach: "#FFAA80",
  gray: "#CBCBCB",
  ink: "var(--kz-ink)",        // chữ/biểu tượng "navy" đọc được ở cả 2 theme
  warn: "var(--kz-warn-ink)",  // chữ cảnh báo trên nền peach
},
```
`globals.css`:
| Biến | `:root` (dark) | `[data-theme="light"]` |
|---|---|---|
| `--kz-ink` | `#B8B3D6` | `#4A3F8C` |
| `--kz-warn-ink` | `#FFAA80` | `#251C53` |

> Lưu ý: `bg-kz-ink/10` không chạy với var dạng hex. Dùng `bg-kz-navy-2/10 [[data-theme=light]_&]:bg-kz-navy-2/10` + dark `bg-kz-lavender/15`. Cách đơn giản nhất: tạo class tiện ích trong `globals.css` (mục 0.3).

### 0.3 Nhãn trạng thái dùng chung (`.kz-badge-*` trong `globals.css` hoặc component `StatusPill`)
| Ý nghĩa | Dùng ở | Icon lucide | Nền / viền / chữ |
|---|---|---|---|
| Mới / Hợp lệ (✅) | Import | `CheckCircle2` | dark: `bg-kz-lavender/15 border-kz-lavender/30 text-kz-lavender`; light: `bg-kz-navy-2/10 border-kz-navy-2/25 text-kz-navy-2` |
| Dùng lại | Import (sprint) | `RefreshCcw` | như "Mới" nhưng nền trong suốt, chỉ viền |
| Cảnh báo (⚠️) | Import, hộp xác nhận | `AlertTriangle` | `bg-kz-peach/20 border-kz-peach/50 text-kz-warn` |
| Trùng | Import | `Copy` | `bg-surface-3 border-kz-gray/40 text-muted` |
| Lỗi (❌) / Quá hạn / Xóa | Import, Danh sách | `XCircle` / `AlertTriangle` / `Trash2` | `bg-accent-subtle border-accent/40 text-accent` |

Kích thước nhãn: `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap`, icon `h-3 w-3`.

**CẤM:** `red-*`, `rose-*` và mọi màu đỏ tươi. Lưu ý `task-card.tsx:138` đang dùng `rose-500` cho nhãn "bug". **Không sao chép kiểu này** sang Danh sách; nhãn bug trong Danh sách dùng kiểu "Lỗi" ở bảng trên. Màu của STATUSES/PRIORITIES/TASK_TYPES trong `constants.ts` được dùng nguyên trạng (chấm màu, icon), đây là dữ liệu sẵn có của Board.

### 0.4 Kích thước chuẩn (bám toolbar hiện tại)
| Thành phần | Class |
|---|---|
| Nút toolbar | `h-8.5 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold rounded-xl` |
| Ô lọc / dropdown | `h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl` |
| Dialog lớn | giống `new-task-dialog.tsx:230`: `w-[96vw] sm:w-[92vw] max-w-5xl h-[90vh] rounded-2xl border border-line bg-surface p-0` |
| Dialog xác nhận | `w-[94vw] max-w-md rounded-2xl` |
| Header dialog | `shrink-0 border-b border-line bg-surface-2/70 px-4 sm:px-6 py-3` |
| Footer dialog | `shrink-0 border-t border-line bg-surface-2/50 px-4 sm:px-6 py-3 flex items-center justify-between gap-2` |
| Focus | `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background` |
| Checkbox | native `<input type="checkbox">` + `h-4 w-4 rounded accent-[#F05922] cursor-pointer`, ô chứa tối thiểu 32×32px (mobile 44×44) |

---

## 1. Toolbar Board thống nhất

### 1.1 Wireframe Desktop (≥ sm)
```
┌─ Header (h-12) ─────────────────────────────────────────────────────────────────────────────┐
│ [Dự án ▾] (Sprint đang chạy) (ROLE) (● Realtime)        [Thành viên (8)] [N Notion Hub] │ [⇪ Import] [+ Task mới] │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
┌─ Filter bar ────────────────────────────────────────────────────────────────────────────────┐
│ [▦ Kanban|☰ Danh sách] │ [🔍 Tìm task…] [Sprint▾][Người▾][Trạng thái▾][Ưu tiên▾][Thời hạn▾][Loại▾]   ‖ [Nhóm: Trạng thái▾][⚙ Cột] [Sắp xếp▾ ⇅] [Xóa lọc (2)] │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
                                                          └ chỉ hiện ở chế độ Danh sách ┘
```
- Nút **Import** đặt ngay **bên trái** "Task mới", cách nhóm Thành viên/Notion bằng divider `h-5 w-px bg-line mx-0.5`.
- Kiểu Import (viền cam, cấp 2 so với "Task mới" nền cam):
  `variant="outline"` + `h-8.5 sm:h-9 px-2.5 sm:px-3 text-xs font-bold rounded-xl border-accent/60 text-accent bg-transparent hover:bg-accent-subtle hover:border-accent`
  Icon `FileSpreadsheet h-3.5 w-3.5`, chữ `Import` (ẩn chữ < sm). `title="Import Sprint & Task từ Excel/CSV (I)"`.
- **Nút chuyển chế độ (`ViewSwitch`)**: segmented control, là phần tử đầu tiên của filter bar.
  - Khung: `inline-flex h-8.5 sm:h-9 rounded-xl border border-line bg-surface p-0.5` + `role="radiogroup" aria-label="Chế độ xem"`.
  - Mỗi lựa chọn: `h-full px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5` + `role="radio" aria-checked`.
  - Active: `bg-kz-navy text-white shadow-sm` (dark: `bg-surface-3 text-foreground ring-1 ring-accent/50`, dùng `[[data-theme=light]_&]:` để đảo). Inactive: `text-muted hover:text-foreground hover:bg-surface-2`.
  - Icon: `LayoutGrid` "Kanban", `List` "Danh sách". `title="Chuyển chế độ xem (V)"`.
- Khi ở **Danh sách**: dropdown Sắp xếp vẫn hiện (đồng bộ với header cột); thêm `[Nhóm theo ▾]` và `[⚙ Cột]`. Thanh tab trạng thái mobile (`board-view.tsx:1209`, `lg:hidden`) **ẩn** ở chế độ Danh sách.

### 1.2 Wireframe Mobile (< sm)
```
┌ Header (h-10) ───────────────────────────────┐
│ [Dự án ▾]           [👥8] [N] [⇪] [+ Tạo]    │   ⇪ = Import icon-only 34×34
├ Search row ──────────────────────────────────┤
│ [🔍 Tìm task…            ] [▦|☰] [⚲ (2)]     │   ▦|☰ = ViewSwitch icon-only (2×32px)
└──────────────────────────────────────────────┘
```
- Import mobile: nút vuông `h-8.5 w-8.5 rounded-xl border border-accent/60 text-accent`, `aria-label="Import Sprint & Task"`.
- ViewSwitch mobile: chỉ icon, `aria-label` cho từng radio: "Kanban", "Danh sách".
- Bottom sheet bộ lọc (`board-view.tsx:1078`): khi ở Danh sách thêm mục "Nhóm theo" (Dropdown h-10) và "Cột hiển thị" **không** áp dụng cho mobile (mobile dùng thẻ).

### 1.3 Quy tắc hiện/ẩn theo quyền
| Phần tử | Hiện khi | Khi không đủ điều kiện |
|---|---|---|
| Import | Có ≥ 1 dự án đang xem mà người dùng có `tasks.create` hoặc `sprints.create` **và** không ở chế độ Viewer | Ẩn hẳn (không hiện nút vô hiệu) |
| Task mới | Như hiện tại (`creatableProjects.length > 0`) | Hiện nhãn "Chỉ xem" như hiện tại |
| ViewSwitch | Luôn hiện | — |
| Cột checkbox (Danh sách) | Có ≥ 1 quyền trong {`tasks.edit`, `tasks.move_status`, `tasks.assign`, `tasks.delete`} ở ≥ 1 dự án đang xem | Ẩn cột checkbox, không có chọn nhiều, bấm dòng vẫn mở modal |
| Phím `I` | Như nút Import | Không làm gì |

### 1.4 Tách component toolbar
Tạo `src/components/board/board-toolbar.tsx` (export 3 component), board-view chỉ còn truyền state.

```ts
// Hàng header
export function BoardHeaderBar(props: {
  projectPicker: React.ReactNode;
  statusBadges?: React.ReactNode;     // sprint đang chạy, role, realtime (giữ nguyên markup cũ)
  projectActions?: React.ReactNode;   // Thành viên + Notion Hub (chỉ khi singleProject)
  canImport: boolean;
  onImport: () => void;
  canCreate: boolean;
  onNewTask: () => void;
}): JSX.Element;

// Hàng lọc desktop + hàng tìm kiếm mobile
export type BoardView = "kanban" | "list";
export type ListGroupBy = "NONE" | "STATUS" | "SPRINT" | "ASSIGNEE" | "PROJECT";
export function BoardFilterBar(props: {
  view: BoardView;
  onViewChange: (v: BoardView) => void;
  filters: BoardFilters;              // { search, sprint, assignee, status, priority, time, type }
  onFiltersChange: (patch: Partial<BoardFilters>) => void;
  sprintOptions: Option[]; assigneeOptions: Option[];
  isMulti: boolean;
  sortBy: SortBy; sortOrder: "asc" | "desc";
  onSortChange: (by: SortBy, order: "asc" | "desc") => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  listControls?: React.ReactNode;     // slot: [Nhóm theo] [Cột], chỉ truyền khi view === "list"
  onOpenMobileFilter: () => void;
}): JSX.Element;

export function ViewSwitch(props: { value: BoardView; onChange: (v: BoardView) => void; compact?: boolean }): JSX.Element;
```
- Có thể tách tiếp `board-mobile-filter-sheet.tsx` (bottom sheet hiện tại) nhận cùng `filters` / `onFiltersChange`.
- Đổi chế độ: cập nhật `?view=list` bằng `history.replaceState` (giống cách xử lý `taskId`), lưu `localStorage["kz.board.view"]`. URL ưu tiên hơn localStorage.

---

## 2. Import Sprint & Task

### 2.1 Chọn dự án đích (Board nhiều dự án)
Tái dùng nguyên markup "Tạo task trong dự án" (`board-view.tsx:1275`). Nên tách thành `ProjectChooserDialog`:
```ts
// src/components/board/project-chooser-dialog.tsx
props: { open: boolean; title: string; icon?: LucideIcon; projects: {id,key,name}[];
         onPick: (projectId: string) => void; onClose: () => void }
```
- Tiêu đề: **"Import vào dự án"**, icon `FileSpreadsheet`. Danh sách chỉ gồm dự án có `tasks.create` hoặc `sprints.create`.
- Chỉ 1 dự án hợp lệ → bỏ qua bước chọn, mở thẳng hộp thoại Import.
- Thêm `role="dialog" aria-modal="true" aria-labelledby`, nút X có `aria-label="Đóng"`, Esc để đóng (hiện chưa có).

### 2.2 Khung hộp thoại Import (`import-dialog.tsx`)
```
┌───────────────────────────────────────────────────────────────────────────┐
│ [▣] Import Sprint & Task                                             [X]  │  header
│     Vào dự án: [KZ] Kho vận KZTEK   · Đổi dự án                           │
├───────────────────────────────────────────────────────────────────────────┤
│   (1)──────────── (2)──────────── (3)                                     │  stepper
│  Chọn file      Xem trước       Kết quả                                   │
├───────────────────────────────────────────────────────────────────────────┤
│                         nội dung bước (scroll)                            │
├───────────────────────────────────────────────────────────────────────────┤
│ thông tin trái                                   [Nút phụ] [Nút chính]    │  footer
└───────────────────────────────────────────────────────────────────────────┘
```
- Kích thước cố định cho cả 3 bước (không nhảy layout): `max-w-5xl h-[90vh]`; mobile `w-screen h-[100dvh] rounded-none`.
- Header: ô icon `h-9 w-9 rounded-xl bg-accent-subtle text-accent` (`FileSpreadsheet`). "Đổi dự án" (link `text-xs text-kz-ink underline`) chỉ hiện ở bước 1 khi Board nhiều dự án.
- **Stepper** (`<ol aria-label="Các bước import">`, bước hiện tại `aria-current="step"`):
  - Vòng `h-6 w-6 rounded-full text-[11px] font-bold flex items-center justify-center`.
  - Hiện tại: `bg-accent text-white ring-4 ring-accent/20`. Đã xong: `bg-kz-navy-2 text-white` (dark `bg-kz-lavender text-kz-navy`) + icon `Check`. Chưa tới: `border border-line-strong text-muted`.
  - Nối: `h-0.5 flex-1 bg-line`, đoạn đã qua `bg-kz-navy-2` (dark `bg-kz-lavender`).
  - Không cho bấm nhảy bước; chỉ dùng nút footer.
- Đóng: bước 1 và 3 đóng ngay. Bước 2 hỏi lại: *"Đóng hộp thoại? Dữ liệu đã đọc từ file sẽ bị bỏ."* [Ở lại] [Đóng]. **Khi đang import: không cho đóng** (X disabled, Esc và click mask không làm gì).

### 2.3 Bước 1: Chọn file
```
┌───────────────────────────────────────────────────────────────┐
│                         ⇪ (40px)                              │
│        Kéo thả file vào đây hoặc  [chọn file từ máy]          │
│   Hỗ trợ .xlsx, .csv · Tối đa 5MB · 500 task và 50 sprint/lần │
└───────────────────────────────────────────────────────────────┘
┌ 📄 Chưa có file mẫu? ────────────────────────────────────────┐
│ File mẫu có sẵn sheet Sprints, Tasks và hướng dẫn từng cột.   │
│                                     [⤓ Tải file mẫu (.xlsx)]  │
└───────────────────────────────────────────────────────────────┘
 • Trạng thái để trống → «Cần làm». Loại để trống → «Công việc».
 • Task trùng (cùng tiêu đề + sprint) sẽ không được tạo lại.
 • File CSV chỉ chứa Task (cột giống sheet Tasks).
```
- Vùng kéo thả: `<label>` bọc `<input type="file" accept=".xlsx,.csv" class="sr-only">`, `h-56 rounded-2xl border-2 border-dashed border-line-strong bg-surface-2/40 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors`.
  - Hover / đang kéo: `border-accent bg-accent-subtle`; chữ "Thả file để tải lên".
  - Bàn phím: focus được (tabIndex 0), Enter/Space mở chọn file.
- Tải file mẫu: `<a href="/templates/kztek-import-task-sprint.xlsx" download>` dạng Button outline `border-line text-kz-ink`, icon `Download`.
- Đã chọn file: thay vùng kéo thả bằng thẻ file `rounded-xl border border-line bg-surface-2 p-3 flex items-center gap-3`: icon `FileSpreadsheet text-accent`, tên (truncate), dung lượng `text-muted`, nút `X` "Bỏ file". Trong lúc đọc: `Loader2 animate-spin` + "Đang đọc file…".
- Lỗi file: hộp `role="alert" rounded-xl border border-accent/40 bg-accent-subtle p-3 text-xs text-foreground`, icon `AlertCircle text-accent`, kèm nút "Chọn file khác".

| Lỗi | Copy |
|---|---|
| Sai đuôi | File không đúng định dạng. Chỉ hỗ trợ .xlsx hoặc .csv. |
| > 5MB | File vượt quá 5MB (hiện {x}MB). Hãy tách thành nhiều file nhỏ hơn. |
| Thiếu sheet | Không tìm thấy sheet «Tasks» hoặc «Sprints». Hãy dùng file mẫu của KZTEK. |
| Sai dòng tiêu đề | Sheet «{sheet}» thiếu cột bắt buộc «{cột}». Không sửa dòng tiêu đề của file mẫu. |
| Rỗng | File không có dòng dữ liệu nào. |
| Vượt giới hạn | File có {n} task (tối đa 500) / {m} sprint (tối đa 50). Hãy tách thành nhiều file. |
| Hỏng / có mật khẩu | Không đọc được file. File có thể bị hỏng hoặc đang đặt mật khẩu. |

Footer: trái `text-xs text-muted` "Bước 1/3"; phải [Hủy] (outline) [Kiểm tra dữ liệu →] (cam, disabled khi chưa đọc xong file). Bấm thì gọi `dryRun`, nút đổi thành `Loader2` + "Đang kiểm tra…". Nếu API lỗi thì hiện hộp lỗi: "Không kiểm tra được dữ liệu: {message}" [Thử lại].

### 2.4 Bước 2: Xem trước
```
┌ Mới ──────┐┌ Dùng lại ─┐┌ Trùng ────┐┌ Lỗi ──────┐┌ Cảnh báo ─┐
│ 32        ││ 1         ││ 7         ││ 2         ││ 3         │   ← thẻ = bộ lọc
│ sẽ tạo    ││ sprint cũ ││ bỏ qua    ││ bỏ qua    ││ vẫn nhập  │
└───────────┘└───────────┘└───────────┘└───────────┘└───────────┘
[ Tasks (40) | Sprints (4) ]        [Tất cả][Hợp lệ][Cảnh báo][Trùng][Lỗi]   [🔍 Tìm theo tên]
┌────┬────────────┬──────────────────────┬──────────┬───────────────────┬─────────┬──────────┬─────────┬──────────┬──────────────────────────────┐
│Dòng│ Kết quả    │ Tiêu đề              │ Loại     │ Trạng thái        │ Ưu tiên │ Người TH │ Sprint  │ Hạn chót │ Lý do                        │
├────┼────────────┼──────────────────────┼──────────┼───────────────────┼─────────┼──────────┼─────────┼──────────┼──────────────────────────────┤
│  3 │ (✓ Mới)    │ Thiết kế API nhập kho│ Công việc│ Cần làm (mặc định)│ Cao     │ Lan N.   │ Sprint 12│ 20/12/2026│                             │
│  5 │ (⚠ Cảnh báo)│ Kiểm thử PDA        │ Lỗi phát…│ Đang thực hiện    │ Trung b.│ —        │ Sprint 12│ —        │ Người thực hiện: không tìm   │
│    │            │                      │          │                   │         │          │         │          │ thấy «lan@x.vn» → để trống   │
│  9 │ (⧉ Trùng)  │ Báo cáo tồn kho      │ …        │ …                 │ …       │ …        │ …       │ …        │ Trùng với task đã có [KZ-12↗]│
│ 14 │ (⧉ Trùng)  │ Thiết kế API nhập kho│ …        │ …                 │ …       │ …        │ …       │ …        │ Trùng với dòng 3             │
│ 18 │ (✕ Lỗi)    │ Tích hợp cân điện tử │ …        │ …                 │ …       │ …        │ …       │[31/02/26]│ Hạn chót: «31/02/2026» không │
│    │            │                      │          │                   │         │          │         │          │ phải ngày hợp lệ             │
└────┴────────────┴──────────────────────┴──────────┴───────────────────┴─────────┴──────────┴─────────┴──────────┴──────────────────────────────┘
Footer: Sẽ tạo 2 sprint mới · 30 task · bỏ qua 9 dòng            [← Chọn file khác]  [Import 32 dòng hợp lệ]
```
**Thẻ thống kê** (`grid grid-cols-2 sm:grid-cols-5 gap-2.5`): `<button aria-pressed>` `rounded-xl border border-line bg-surface-2/60 p-3 text-left`; số `text-xl font-bold`, chú thích `text-[11px] text-muted`; viền trái 3px theo màu nhãn ở mục 0.3. Đang chọn: `ring-2 ring-accent border-transparent`. Bấm lại để bỏ lọc. Thẻ có giá trị 0 vẫn hiện nhưng mờ `opacity-60`.
- "Mới" = sprint mới + task mới (kể cả dòng cảnh báo). "Dùng lại" chỉ áp dụng cho sprint. "Cảnh báo" là tập con của dòng sẽ nhập.

**Tab** Tasks / Sprints: `role="tablist"`, tab active `border-b-2 border-accent text-foreground font-bold`, inactive `text-muted`. Số đếm trong chip `rounded-full bg-surface-3 px-1.5 text-[10px]`. Tab mặc định: Tasks; nếu Tasks không có dòng nào thì mở Sprints. Tab có dòng lỗi thêm chấm cam `h-1.5 w-1.5 rounded-full bg-accent`.

**Bộ lọc nhanh**: chip `h-7 px-2.5 rounded-full border text-[11px] font-semibold`; active `bg-kz-navy text-white border-kz-navy` (dark `bg-surface-3 text-foreground border-accent/50`). Đồng bộ 2 chiều với thẻ thống kê.

**Bảng xem trước**
- `text-xs`, header sticky `bg-surface-2/90 backdrop-blur text-[10px] uppercase tracking-wider text-muted font-bold`, dòng `divide-y divide-line/60`, cuộn ngang trong vùng bảng; cột Dòng + Kết quả + Tiêu đề `sticky left-0` trên desktop.
- Độ rộng: Dòng 56 · Kết quả 112 · Tiêu đề min 240 · Loại 112 · Trạng thái 150 · Ưu tiên 100 · Người TH 140 · Sprint 120 · Hạn chót 100 · Story points 64 (ẩn < lg) · Nhãn 120 (ẩn < lg) · Lý do min 260.
- Giá trị hiển thị là **giá trị đã chuẩn hóa** (tên tiếng Việt theo constants). Giá trị lấy mặc định: `text-muted italic` + hậu tố, ví dụ *Cần làm (mặc định)*, *Công việc (mặc định)*, *Trung bình (mặc định)*.
- Ô gây lỗi: `bg-accent-subtle text-accent font-semibold` + giữ nguyên giá trị gốc trong «». Ô gây cảnh báo: `bg-kz-peach/15`.
- Lý do: mỗi lý do 1 dòng `"{Cột}: {mô tả}"`, tối đa 2 dòng, thừa thì hiện "+{n} lý do khác" (bấm để mở rộng dòng). Dòng lỗi: cả dòng `bg-accent-subtle/40`. Dòng trùng: chữ `text-muted`.
- Link mã task cũ: `font-mono font-bold text-accent underline-offset-2 hover:underline`, mở `/board?projects={id}&taskId={taskId}` ở **tab mới** (`target="_blank" rel="noopener"`, icon `ExternalLink h-3 w-3`), để không mất dữ liệu xem trước.
- Tab Sprints: Dòng · Kết quả · Tên sprint · Mục tiêu · Bắt đầu · Kết thúc · Trạng thái · Lý do. Sprint đã có: nhãn "Dùng lại" + lý do *"Đã có trong dự án — dùng lại, không ghi đè"*; khác mục tiêu/ngày thì thành "Cảnh báo": *"Đã có sprint cùng tên với ngày 01/12–14/12/2026 khác file — dùng sprint cũ"*.
- > 200 dòng: dùng virtual scroll như Danh sách (mục 3.9).
- Lọc ra rỗng: "Không có dòng nào ở nhóm này." (`text-muted text-xs py-10 text-center`).

**Copy lý do mẫu** (dev dùng thống nhất):
| Mã | Copy |
|---|---|
| TASK_EXISTS | Trùng với task đã có {KZ-12} |
| TASK_DUP_FILE / SPRINT_DUP_FILE | Trùng với dòng {X} |
| SPRINT_EXISTS | Đã có trong dự án, dùng lại sprint cũ |
| Sprint không tồn tại | Sprint: «{tên}» không có trong file và dự án |
| Người TH không tìm thấy | Người thực hiện: không tìm thấy «{giá trị}» trong thành viên dự án → để trống |
| Người TH trùng tên | Người thực hiện: có {n} người tên «{tên}» → để trống, hãy dùng email |
| Nhãn mới | Nhãn: sẽ tạo mới «{tên}» |
| Thiếu quyền tạo task | Task: bạn không có quyền tạo task |
| Thiếu quyền tạo sprint | Sprint: bạn không có quyền tạo sprint mới |
| Ngày sai | {Cột}: «{giá trị}» không phải ngày hợp lệ (dd/mm/yyyy) |
| Kết thúc < bắt đầu | Ngày kết thúc phải sau hoặc bằng ngày bắt đầu |
| Giá trị không hợp lệ | {Cột}: «{giá trị}» không hợp lệ. Chọn một trong: {danh sách} |
| Quá dài | {Cột}: dài {n} ký tự, tối đa {max} |
| Story points | Story points: phải là số nguyên từ 0 đến 100 |

Footer bước 2: trái `text-xs text-muted` "Sẽ tạo {s} sprint mới · {t} task · bỏ qua {k} dòng". Phải [← Chọn file khác] (outline) [**Import {N} dòng hợp lệ**] (cam, `font-bold`).
- N = 0: nút disabled, tooltip *"Không có dòng hợp lệ để import"*.
- **Đang import**: phủ vùng nội dung `absolute inset-0 bg-surface/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2`, `Loader2 h-8 w-8 animate-spin text-accent`, "Đang import {N} dòng…", phụ đề "Vui lòng không đóng cửa sổ này." (`aria-live="polite"`, `aria-busy="true"` trên dialog).

### 2.5 Bước 3: Kết quả
```
┌──────────────────────────────────────────────────────────────────────┐
│ (✓)  Import hoàn tất                                                  │
│      File "ke-hoach-thang12.xlsx" · KZ · 04/12/2026 14:32             │
├───────────────────────────────┬──────────────────────────────────────┤
│ SPRINT                        │ TASK                                 │
│  2 tạo mới                    │  30 tạo mới                          │
│  1 dùng lại                   │   6 trùng (bỏ qua)                   │
│  1 trùng trong file (bỏ qua)  │   2 lỗi (bỏ qua)                     │
└───────────────────────────────┴──────────────────────────────────────┘
┌ ⧉ Trùng lặp (6) ─────────────────────────────────────────────────────┐
│ Trùng với task đã có (4):  [KZ-12] [KZ-15] [KZ-18] [KZ-21]            │
│ Trùng trong file (2):      dòng 14 (giống dòng 3) · dòng 27 (giống 9) │
└──────────────────────────────────────────────────────────────────────┘
┌ ✕ Dòng lỗi (2) ──────────────────────────────────────────────────────┐
│ Dòng 18 · Hạn chót: «31/02/2026» không phải ngày hợp lệ               │
│ Dòng 22 · Sprint: «Sprint 99» không có trong file và dự án            │
└──────────────────────────────────────────────────────────────────────┘
ⓘ Đã tạo 3 nhãn mới · 3 task chưa có người thực hiện · Đã giao việc cho 5 người khác
Footer: [Import file khác]                 [⤓ Tải báo cáo (.xlsx)]  [Đi tới Board]
```
- Banner: icon tròn `h-10 w-10 bg-kz-navy-2/10 text-kz-ink` (`CheckCircle2`); tiêu đề `text-base font-bold`.
- 2 khối số: `grid sm:grid-cols-2 gap-3`, mỗi khối `rounded-xl border border-line p-4`; nhãn khối `text-[10px] uppercase tracking-wider font-bold text-kz-ink`; số `text-lg font-bold tabular-nums`; "tạo mới" `text-foreground`, "trùng/lỗi" `text-muted`; dòng lỗi có số > 0 dùng `text-accent`.
- Khối Trùng lặp: chip mã task `rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-accent hover:border-accent`. **Bấm chip → đóng dialog và mở `TaskDialog` của task đó trên Board** (`setOpenTaskId`). Quá 12 chip thì hiện nút "Xem tất cả ({n})". Khối này liệt kê cả sprint trùng (tên + số dòng).
- Khối Dòng lỗi: 5 dòng đầu, thêm nút "Xem tất cả ({n})". Không có trùng/lỗi thì ẩn khối tương ứng.
- Tải báo cáo: Button outline `border-line text-kz-ink`, icon `Download`; trong lúc tạo file: `Loader2` + "Đang tạo báo cáo…". Tên file: `bao-cao-import_{KEY}_{yyyyMMdd-HHmm}.xlsx`.
- **Đi tới Board** (cam): đóng dialog; nếu dự án đích chưa nằm trong bộ lọc Board thì thêm vào; nếu đang lọc làm ẩn task mới thì hiện toast "Một số task mới đang bị ẩn bởi bộ lọc · [Xóa lọc]".
- Kết quả server khác bản xem trước (dữ liệu dự án vừa đổi): dòng ⓘ `text-kz-warn` *"Kết quả khác bản xem trước do dữ liệu dự án vừa thay đổi."*
- 0 task được tạo: banner dùng icon `Info` và tiêu đề **"Không có dữ liệu mới nào được tạo"**, phụ đề "Tất cả các dòng đều trùng hoặc lỗi."
- **Lỗi hệ thống (transaction rollback)**: banner `XCircle text-accent`, **"Import thất bại — chưa có dữ liệu nào được ghi"**, chi tiết `text-xs text-muted`; footer [Quay lại xem trước] [Thử lại].
- 429 (rate-limit): "Bạn đang import quá nhanh. Vui lòng thử lại sau {s} giây."

### 2.6 Thông báo
**a) Chuông của người import** (type đề xuất `IMPORT_RESULT`, link `/board?projects={projectId}`):
- Tiêu đề: `Import hoàn tất — "ke-hoach-thang12.xlsx"` (có lỗi: thêm ` · 2 dòng lỗi`).
- Nội dung (giữ đúng mẫu PLAN, xuống dòng giữ nguyên trong panel chuông, `whitespace-pre-line`):
```
SPRINT: 2 tạo mới · 1 dùng lại · 1 trùng trong file (bỏ qua)
TASK: 30 tạo mới · 6 trùng (bỏ qua) · 2 lỗi (bỏ qua)
  ├ Trùng với task đã có (4): KZ-12, KZ-15, KZ-18, KZ-21
  └ Trùng trong file (2): dòng 14, dòng 27
Đã tạo 3 nhãn mới · 3 task chưa có người thực hiện
```
- Danh sách mã quá 10 thì cắt: "KZ-12, KZ-15, … và 8 task khác".

**b) Thông báo gộp cho người được giao** (dùng chung Import và Sửa hàng loạt; type `TASK_ASSIGNED_BULK`):
- Tiêu đề: `{Người thao tác} đã giao cho bạn {n} công việc mới — {KEY} · {Tên dự án}` (sửa hàng loạt: bỏ chữ "mới").
- Nội dung: tối đa 5 dòng `{KZ-31} {Tiêu đề rút gọn 60 ký tự} · hạn {dd/mm}`, sau đó "… và {k} công việc khác".
- Link: `/board?projects={projectId}&view=list&assignee=me` (mở Danh sách, lọc việc của tôi).
- n = 1 thì dùng thông báo `TASK_ASSIGNED` cũ.
- Đổi trạng thái hàng loạt (type `TASK_STATUS_BULK`): `{Người} đã chuyển {n} công việc sang «{Trạng thái}»` + danh sách tương tự.
- Kênh email/Zalo/Messtie: cùng nội dung dạng text thuần, không dùng ký tự cây `├ └`.

### 2.7 Báo cáo `.xlsx` (3 sheet, dùng `excel-common.ts`)
Quy ước chung: logo KZTEK góc trên trái sheet Tổng hợp (không đổi tỉ lệ); header bảng **nền #251C53 chữ trắng đậm**; tiêu đề nhóm **nền #F05922 chữ trắng**; viền `#CBCBCB`; freeze dòng header; bật AutoFilter; font mặc định của `excel-common`.

**Sheet 1 – Tổng hợp**
```
[LOGO]  BÁO CÁO IMPORT SPRINT & TASK                  (navy, 16pt, bold)
Dự án: KZ — Kho vận KZTEK      File: ke-hoach-thang12.xlsx
Người import: Nguyễn Văn A     Thời gian: 04/12/2026 14:32
┌─────────┬─────────┬──────────┬──────────────────┬──────────────────┬─────┬──────────┐
│Đối tượng│ Tạo mới │ Dùng lại │ Trùng trong file │ Trùng với dữ liệu│ Lỗi │ Cảnh báo │  ← nền navy
├─────────┼─────────┼──────────┼──────────────────┼──────────────────┼─────┼──────────┤
│ Sprint  │ 2       │ 1        │ 1                │ —                │ 0   │ 0        │
│ Task    │ 30      │ —        │ 2                │ 4                │ 2   │ 3        │
└─────────┴─────────┴──────────┴──────────────────┴──────────────────┴─────┴──────────┘
Ghi chú (nền cam): Đã tạo 3 nhãn mới · 3 task chưa có người thực hiện · Đã giao việc cho 5 người khác
```
**Sheet 2 – Chi tiết**: `Sheet | Dòng | Tên | Kết quả | Mã | Lý do | Mã task` (rộng 10/8/45/14/18/60/12).
Kết quả ghi chữ: `Tạo mới`, `Dùng lại`, `Cảnh báo`, `Trùng`, `Lỗi`. Tô màu: Dùng lại fill `#B8B3D6`; Cảnh báo fill `#FFAA80`; Trùng fill `#CBCBCB`; Lỗi chữ `#F05922` đậm (không fill). Mã task là hyperlink tới task.
**Sheet 3 – Trùng lặp**: `Loại trùng | Sheet | Dòng | Tên trong file | Trùng với | Mã task cũ / Dòng gốc` với Loại trùng ghi tiếng Việt ("Task đã có trong dự án", "Trùng trong file", "Sprint đã có", "Sprint trùng trong file"). Không có dòng trùng thì ghi 1 dòng "Không có dữ liệu trùng".
Số liệu 3 sheet **phải khớp** thông báo ở 2.6a.

---

## 3. Chế độ Danh sách + Sửa hàng loạt

### 3.1 Bố cục bảng (desktop ≥ md)
```
┌───┬────────┬───────────────────────────────┬──────┬─────────────┬────────────────┬──────────┬────────────┬───────────┬──────────┬────┬──────────┬───────────┐
│ ☐ │ Mã ↕   │ Tiêu đề ↕                     │ Dự án│ Loại ↕      │ Trạng thái ↕   │ Ưu tiên ↓│ Người TH ↕ │ Sprint ↕  │ Hạn chót↕│ SP │ Nhãn     │ Cập nhật ↕│
├───┴────────┴───────────────────────────────┴──────┴─────────────┴────────────────┴──────────┴────────────┴───────────┴──────────┴────┴──────────┴───────────┤
│ ☐ ▾ ● Đang thực hiện  12 task · 34 pts                                                                                                                │ ← nhóm
├───┬────────┬───────────────────────────────┬──────┬─────────────┬────────────────┬──────────┬────────────┬───────────┬──────────┬────┬──────────┬───────────┤
│ ☑ │ KZ-12  │ Thiết kế API nhập kho  💬3    │ [KZ] │ ▣ Công việc │ ● Đang thực hiện│ ↑ Cao   │ (LN) Lan N.│ Sprint 12 │ ⚠ 01/12  │ 5  │ api +1   │ 2 giờ trước│ ← đã chọn
│ ☐ │ OPS-8  │ Cấu hình máy quét…            │ [OPS]│ ▣ Lỗi phát… │ ● Đang thực hiện│ = TB    │ —          │ —         │ 20/12    │ —  │          │ hôm qua   │
└───┴────────┴───────────────────────────────┴──────┴─────────────┴────────────────┴──────────┴────────────┴───────────┴──────────┴────┴──────────┴───────────┘
│ ☐ ▸ ● Cần làm  8 task · 13 pts  (thu gọn)                                                                                                             │
```
| Cột | Rộng | Nội dung / class | Sort (`sortBy`) | Ẩn được |
|---|---|---|---|---|
| ☐ | 40 | checkbox | — | Không |
| Mã | 88 | `font-mono text-[11px] font-bold text-muted` `{KEY}-{number}` | CREATED_AT | Không |
| Tiêu đề | flex, min 280 | `text-[13px] font-semibold text-foreground truncate`, hover `text-accent`; chip "Ticket KH" như task-card; số comment `text-muted` | TITLE | Không |
| Dự án | 72 | chip key giống `task-card.tsx:83`, **chỉ khi xem ≥ 2 dự án** | PROJECT* | Có |
| Loại | 128 | `TypeIcon` + label | TYPE* | Có |
| Trạng thái | 144 | chấm màu `h-2 w-2` (STATUSES.color) + label `text-xs` | STATUS* | Có |
| Ưu tiên | 112 | pill giống `task-card.tsx:100` | PRIORITY | Có |
| Người thực hiện | 160 | Avatar 22px + tên rút gọn; trống: "—" `text-muted` | ASSIGNEE* | Có |
| Sprint | 140 | tên sprint truncate; trống "—" | SPRINT* | Có |
| Hạn chót | 104 | `dd/MM/yyyy`; **quá hạn** (chưa Hoàn thành): `text-accent font-semibold` + `AlertTriangle h-3 w-3` + `sr-only` "Quá hạn" | DUE_DATE | Có |
| Story points | 56, phải | `tabular-nums`; trống "—" | STORY_POINTS | Có |
| Nhãn | 160 | tối đa 2 chip + "+n" (kiểu chip trung tính của task-card; nhãn bug dùng kiểu "Lỗi" ở 0.3) | — | Có (mặc định ẩn < xl) |
| Cập nhật lúc | 112 | thời gian tương đối, `title` = giờ đầy đủ | UPDATED_AT* | Có |
`*` = giá trị `sortBy` mới chỉ dùng ở Danh sách. Khi quay về Kanban với sort này, Kanban xử lý như `MANUAL` và dropdown hiển thị "Kéo thả" (giả định, xem câu hỏi Q3).

- Bảng: `table-fixed w-full text-xs`, khung `rounded-2xl border border-line bg-surface/90 overflow-hidden` (giống `ticket-list-view.tsx:608`), vùng cuộn `overflow-auto flex-1`.
- Header: `sticky top-0 z-20 bg-surface-2/95 backdrop-blur text-[10px] uppercase tracking-wider font-bold text-muted h-9`. Cột ☐ + Mã + Tiêu đề `sticky left-0` (nền đặc để không lộ chữ khi cuộn ngang).
- Header sort: `<th aria-sort="ascending|descending|none">` chứa `<button class="inline-flex items-center gap-1 hover:text-foreground">`; icon `ArrowUp`/`ArrowDown` `text-accent` khi đang sort, `ChevronsUpDown opacity-0 group-hover:opacity-60` khi chưa. Bấm lần 1 → tăng dần, lần 2 → giảm dần, lần 3 → về mặc định (`MANUAL`).
- Dòng: `h-10 border-b border-line/60 hover:bg-surface-2/70 cursor-pointer`. **Đã chọn**: `bg-accent-subtle` + `shadow-[inset_3px_0_0_var(--accent)]`. Dòng thuộc dự án Viewer: thêm icon `Eye h-3 w-3 text-muted` cạnh mã, `title="Chỉ xem"`.
- **Bấm dòng** (ngoài ô checkbox) → mở `TaskDialog`. Ô checkbox có `onClick stopPropagation`.

### 3.2 Nhóm theo & ẩn/hiện cột
- `[Nhóm theo ▾]`: Không nhóm / Trạng thái / Sprint / Người thực hiện / Dự án (chỉ khi xem ≥ 2 dự án). Mặc định **Trạng thái**. Lưu `localStorage["kz.board.list.groupBy"]`.
- Thứ tự nhóm: Trạng thái theo STATUSES; Sprint: Đang chạy → Lên kế hoạch → Hoàn thành → "Không sprint"; Người: A–Z, "Chưa giao" cuối; Dự án theo thứ tự trong bộ chọn dự án.
- Dòng nhóm: `sticky top-9 z-10 h-9 bg-surface-2 border-b border-line text-xs font-bold`; [☐ tri-state] [`ChevronDown`/`ChevronRight` button `aria-expanded`] [chấm màu/avatar] Tên nhóm · chip `{n} task` · `Σ {pts} pts` (`text-muted tabular-nums`, căn phải). Nhóm rỗng: ẩn.
- Thu gọn lưu theo phiên (state, không cần localStorage).
- `[⚙ Cột]` (`column-settings.tsx`): popover `w-56 rounded-xl border border-line bg-surface shadow-xl p-1.5`, danh sách checkbox các cột ẩn được + nút "Khôi phục mặc định". Lưu `localStorage["kz.board.list.columns.{userId}"]`.

### 3.3 Mobile (< md): thẻ rút gọn
```
┌──────────────────────────────────────────┐
│ ▾ ● Đang thực hiện · 12 task · 34 pts     │  sticky
├──────────────────────────────────────────┤
│ [☐] KZ-12 ▣  [KZ]              ↑ Cao      │
│ Thiết kế API nhập kho cho kho Bắc Ninh    │  2 dòng
│ ● Đang thực hiện   ⚠ 01/12   5 pts   (LN) │
└──────────────────────────────────────────┘
```
- Thẻ: `rounded-xl border border-line bg-surface p-3 space-y-1.5 active:scale-[0.99]`; đã chọn `border-accent bg-accent-subtle`.
- Checkbox **chỉ hiện ở chế độ chọn**. **Nhấn giữ 450ms** → vào chế độ chọn + chọn thẻ đó (`navigator.vibrate?.(10)`); trong chế độ chọn, chạm = bật/tắt chọn; chạm ra ngoài không thoát. Hủy nhấn giữ nếu ngón tay di chuyển > 8px (để không xung đột cuộn).
- Thanh chế độ chọn thay hàng tìm kiếm: `[X] Đã chọn 3   [Chọn tất cả]`.
- Ngoài chế độ chọn: chạm thẻ → mở TaskDialog.

### 3.4 Chọn nhiều
- **Checkbox dòng**: `aria-label="Chọn {KZ-12}: {tiêu đề}"`. **Shift + click**: chọn/bỏ cả đoạn từ dòng bấm trước đó (theo thứ tự đang hiển thị, bỏ qua nhóm thu gọn).
- **Checkbox header** (tri-state, set `indeterminate` qua ref): chọn/bỏ mọi task trong các nhóm **đang mở**. `aria-label="Chọn tất cả task đang hiển thị"`.
- Khi header được chọn và còn task khớp lọc nằm trong nhóm thu gọn → banner trên bảng:
  `rounded-lg bg-kz-navy-2/10 text-xs px-3 py-1.5`: *"Đã chọn 40 task đang hiển thị. [Chọn tất cả 58 task khớp bộ lọc]"*. Sau khi chọn: *"Đã chọn tất cả 58 task khớp bộ lọc. [Bỏ chọn]"*.
- **Checkbox nhóm**: chọn/bỏ toàn bộ task của nhóm (kể cả khi nhóm đang thu gọn).
- **Task đã chọn bị ẩn bởi bộ lọc**: trên thanh thao tác hiện `· 3 đang bị ẩn bởi bộ lọc` (`text-kz-peach`) kèm menu nhỏ [Hiện lại (xóa lọc)] [Bỏ chọn các task ẩn]. Các task ẩn **vẫn được tính** vào thao tác hàng loạt (hộp xác nhận ghi rõ).
- Chọn > 200: thanh vẫn hiện, các nút thao tác vô hiệu, tooltip *"Tối đa 200 task mỗi lần — đang chọn {n}"*.
- Đổi sang Kanban → **xóa lựa chọn** (giả định). Task bị xóa/mất quyền qua realtime → tự rời khỏi lựa chọn.
- Không cho chọn chữ khi shift-click: `select-none` trên tbody khi giữ Shift.

### 3.5 Thanh thao tác hàng loạt (`bulk-action-bar.tsx`)
```
           ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
desktop →  │ (12) Đã chọn 12 task · 3 đang bị ẩn │ [◐ Trạng thái][⚑ Ưu tiên][▣ Loại][👤 Người TH][⏱ Sprint][📅 Hạn chót][# Points][🏷 Nhãn] │ [🗑 Xóa] │ [X] │
           └──────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- Vị trí: `fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(100%-2rem,1100px)]`, nằm trên mọi nội dung nhưng dưới dialog (z-50). Vào/ra: `animate-fade-in-up` / trượt xuống 150ms. Bảng thêm `pb-20` khi thanh hiện để dòng cuối không bị che.
- Khung: `rounded-2xl bg-kz-navy text-white border border-white/10 shadow-2xl shadow-black/40 px-3 py-2 flex items-center gap-1.5` (**navy ở cả 2 theme**, đây là điểm nhấn thương hiệu).
- `role="toolbar" aria-label="Thao tác hàng loạt"`; vùng đếm `aria-live="polite"`.
- Ô đếm: chip `h-6 min-w-6 rounded-full bg-accent text-white text-[11px] font-bold px-1.5` + "Đã chọn {n} task" `text-xs font-semibold`.
- Nút trường: `h-8 px-2.5 rounded-lg text-xs font-semibold text-white/90 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-kz-peach flex items-center gap-1.5`, icon `h-3.5 w-3.5 text-kz-lavender`; khi popover mở: `bg-white/15`.
- **Thứ tự cố định**: Trạng thái · Ưu tiên · Loại · Người thực hiện · Sprint · Hạn chót · Story points · Nhãn · | Xóa · | Bỏ chọn.
- Xóa: `border border-accent/70 text-kz-peach hover:bg-accent hover:text-white`, icon `Trash2`. **Ẩn hẳn** nếu không có `tasks.delete` ở dự án nào trong lựa chọn.
- Bỏ chọn: icon `X`, `aria-label="Bỏ chọn (Esc)"`.
- **Nút vô hiệu**: dùng `aria-disabled="true"` (không dùng `disabled`, để vẫn focus được và hiện tooltip), class `opacity-40 cursor-not-allowed hover:bg-transparent`, tooltip qua `Tooltip` (`src/components/ui/tooltip.tsx`) + `aria-describedby`.

| Trường hợp | Trạng thái nút | Tooltip |
|---|---|---|
| Không có quyền ở **mọi** dự án trong lựa chọn | vô hiệu | Bạn không có quyền {đổi trạng thái / sửa task / giao việc} ở các dự án đã chọn |
| Có quyền ở **một phần** dự án | bật | (không tooltip; hộp xác nhận liệt kê task bị bỏ qua) |
| Sprint / Nhãn khi lựa chọn thuộc ≥ 2 dự án | vô hiệu | Chỉ đổi {Sprint/Nhãn} khi các task cùng một dự án (đang chọn {k} dự án) |
| Người thực hiện khi không có ai là thành viên của tất cả dự án | bật (chỉ còn "Bỏ người thực hiện") | — |
| > 200 task | tất cả trừ Bỏ chọn vô hiệu | Tối đa 200 task mỗi lần — đang chọn {n} |
| Đang gửi yêu cầu | mọi nút vô hiệu, ô đếm thành `Loader2` | Đang cập nhật… |

**Mobile (< md)**: thanh dính đáy toàn chiều ngang `fixed inset-x-0 bottom-0 rounded-t-2xl pb-[max(0.5rem,env(safe-area-inset-bottom))]`, gồm `[X] Đã chọn 3 · [✎ Sửa ▾] [🗑]`. "Sửa" mở bottom sheet liệt kê 8 trường (mỗi trường 1 hàng `h-12`, trường vô hiệu hiện lý do bằng chữ nhỏ ngay dưới thay vì tooltip). Chọn trường → sheet chuyển sang nội dung popover của trường đó.

### 3.6 Popover chọn giá trị (`bulk-field-popovers.tsx`)
Chung: mở **phía trên** nút (`side="top"`), `w-64 rounded-xl border border-line bg-surface text-foreground shadow-2xl p-1.5`, tiêu đề `px-2 py-1 text-[10px] uppercase font-bold text-muted`. Mục: `h-8 px-2 rounded-lg text-xs flex items-center gap-2 hover:bg-surface-2`, điều hướng ↑/↓, Enter chọn, Esc đóng (focus trả về nút). Nếu tất cả task đã chọn có cùng giá trị → mục đó có `Check text-accent` + "(hiện tại)"; khác nhau → tiêu đề ghi "Đang có nhiều giá trị khác nhau". Chọn xong → mở hộp xác nhận (3.7).

| Trường | Nội dung popover |
|---|---|
| Trạng thái | 5 mục STATUSES (chấm màu + label) |
| Ưu tiên | 4 mục PRIORITIES (`PriorityIcon` + label), thứ tự Khẩn cấp → Thấp |
| Loại | 4 mục TASK_TYPES (`TypeIcon` + label) |
| Người thực hiện | ô tìm kiếm `h-8`; mục đầu "Bỏ người thực hiện" (`UserX`); danh sách thành viên **chung của tất cả dự án đã chọn**; chân popover `text-[10px] text-muted`: "Chỉ hiện người là thành viên của cả {k} dự án đã chọn" (khi k ≥ 2) |
| Sprint | "Không sprint"; nhóm "Đang chạy", "Lên kế hoạch"; "Hoàn thành" thu gọn trong mục "Sprint đã hoàn thành ▸" |
| Hạn chót | chip nhanh: Hôm nay · Ngày mai · Thứ Sáu này · +7 ngày; lịch (Calendar của PrimeReact, `inline`); nút "Xóa hạn chót" (`text-accent`); [Tiếp tục] |
| Story points | chip 0 · 1 · 2 · 3 · 5 · 8 · 13; ô số 0–100 (báo lỗi `text-accent text-[11px]` "Nhập số nguyên từ 0 đến 100"); "Xóa story points"; [Tiếp tục] |
| Nhãn | segmented `[+ Thêm nhãn | − Gỡ nhãn]`; danh sách checkbox nhãn của dự án. Chế độ Gỡ chỉ liệt kê nhãn đang có trên lựa chọn kèm số `(5/12)`. Chân: [Tiếp tục (2 nhãn)] |

### 3.7 Hộp xác nhận sửa (`bulk-confirm-dialog.tsx`, mode="edit")
```
┌ Xác nhận thay đổi ─────────────────────────────── [X] ┐
│ Đổi trạng thái 12 task → ● Đang thực hiện             │
│                                                       │
│  ✓ Sẽ cập nhật         9                              │
│  = Không thay đổi      1   (đã ở trạng thái này) ▸    │
│  ⊘ Bỏ qua              2   (không có quyền) ▾         │
│      KZ-3 · OPS-8                                     │
│  ⓘ 3 task trong số này đang bị ẩn bởi bộ lọc          │
├───────────────────────────────────────────────────────┤
│                               [Hủy]  [Áp dụng cho 9]  │
└───────────────────────────────────────────────────────┘
```
- Câu tóm tắt theo trường: *Đổi {trường} {n} task → {giá trị}*; Nhãn: *Thêm 2 nhãn «api», «kho» vào 12 task* / *Gỡ nhãn «cũ» khỏi 5 task*; Hạn chót xóa: *Xóa hạn chót của 12 task*; Người TH bỏ: *Bỏ người thực hiện của 12 task*.
- 3 dòng số `grid grid-cols-[auto_1fr_auto]`; dòng "Bỏ qua" `text-kz-warn`; danh sách mã thu gọn/mở rộng (`<details>`), mã `font-mono`. Lý do bỏ qua: *không có quyền*, *người thực hiện không thuộc dự án*, *task đã bị xóa*.
- Nút chính cam `Áp dụng cho {n}`; n = 0 → chỉ còn [Đóng] và dòng *"Không có task nào cần thay đổi."*
- Đang gửi: nút chính `Loader2` + "Đang áp dụng…", khóa đóng dialog.
- Số liệu "Không thay đổi / Bỏ qua" tính trước ở client để hiển thị; server là nguồn đúng cuối cùng (toast dùng số của server).

### 3.8 Hộp xác nhận xóa (mode="delete")
```
┌ (🗑) Xóa vĩnh viễn 10 task? ───────────────────── [X] ┐
│  Sẽ xóa 10 task                                        │
│  Bỏ qua 2 task không có quyền xóa: KZ-3, OPS-8         │
│  Bỏ qua 1 task đang liên kết Ticket khách hàng: KZ-9   │
│ ┌───────────────────────────────────────────────────┐ │
│ │ ⚠ Toàn bộ bình luận, subtask, file đính kèm và    │ │  bg-kz-peach/20 border-kz-peach/50
│ │   lịch sử của các task này sẽ bị xóa.             │ │
│ │   Thao tác này KHÔNG THỂ hoàn tác.                │ │
│ └───────────────────────────────────────────────────┘ │
│  Gõ 10 để xác nhận                                     │
│  [________]                                            │
├────────────────────────────────────────────────────────┤
│                              [Hủy]  [Xóa 10 task]      │
└────────────────────────────────────────────────────────┘
```
- Icon đầu: `h-10 w-10 rounded-full bg-accent-subtle text-accent` `Trash2`.
- Ô nhập: `inputMode="numeric" autoComplete="off"`, `aria-describedby` trỏ tới câu "Gõ {n} để xác nhận". Số phải gõ = **số task sẽ bị xóa thật** (sau khi trừ bỏ qua).
- Nút Xóa: `bg-accent text-white` chỉ bật khi giá trị đúng; mặc định focus vào **ô nhập**, không focus nút Xóa.
- 0 task xóa được → không có ô nhập, chỉ nút [Đóng], câu *"Không có task nào có thể xóa."*

### 3.9 Kết quả, toast & Hoàn tác (`bulk-result-toast.tsx`)
```
┌───────────────────────────────────────────────────────────────────────┐
│ ✓ Đã cập nhật 9 · Không thay đổi 1 · Bỏ qua 2 (không có quyền)  [Hoàn tác (8)] [X] │
│ ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔ (thanh tiến trình cam co lại trong 10s)           │
└───────────────────────────────────────────────────────────────────────┘
```
- Component tự làm (PrimeReact Toast khó gắn nút và đếm ngược): `fixed left-1/2 -translate-x-1/2 bottom-20 z-40` (nằm trên thanh thao tác; mobile `bottom-24`), `rounded-xl border border-line bg-surface shadow-2xl px-3 py-2 text-xs`, `role="status" aria-live="polite"`.
- Nút **Hoàn tác (s)**: `text-accent font-bold hover:underline`; đếm ngược 10 giây; **dừng đếm khi hover hoặc focus** để người dùng kịp bấm. Hết giờ: toast tự đóng.
- Sau Hoàn tác: *"Đã hoàn tác {n} task"*; lỗi: *"Không hoàn tác được: {lý do}"* (icon `XCircle text-accent`, không tự đóng).
- Xóa: *"Đã xóa 10 · Bỏ qua 2 (không có quyền: KZ-3, OPS-8) · Bỏ qua 1 (liên kết Ticket KH: KZ-9)"*, **không có** nút Hoàn tác, tự đóng sau 6 giây.
- Lỗi API: *"Không cập nhật được: {message}"* + [Thử lại]; 429: *"Thao tác quá nhanh, thử lại sau {s} giây."*
- Sau khi sửa: **giữ lựa chọn** (để thao tác tiếp). Sau khi xóa: bỏ chọn các task đã xóa.

### 3.10 Trạng thái màn hình
| Trạng thái | Hiển thị |
|---|---|
| Đang tải | Skeleton 8 dòng `h-10` với các khối `bg-surface-2 animate-pulse` theo độ rộng cột (mobile: 4 thẻ) |
| Dự án chưa có task | Icon `ListTodo h-10 w-10 text-kz-ink`, "Chưa có task nào", phụ "Tạo task đầu tiên hoặc import từ Excel.", nút [Task mới] [Import] (theo quyền) |
| Không khớp lọc | Icon `SearchX`, **"Không có task khớp bộ lọc"**, nút [Xóa bộ lọc] (outline cam) |
| Lỗi tải | Giữ thông điệp hiện có "Không thể tải thông tin dự án." + [Tải lại] |
| Mất realtime | Giữ badge "Mất kết nối" hiện có; không chặn thao tác |
| Viewer toàn bộ | Không có cột checkbox, không có thanh thao tác; banner Viewer hiện có vẫn hiện |
| > 200 task | Virtual scroll (dòng cố định 40px, dòng nhóm 36px, overscan 10); dùng `aria-rowcount`/`aria-rowindex` |

---

## 4. Phím tắt & Accessibility
| Phím | Phạm vi | Hành động |
|---|---|---|
| `Esc` | Danh sách | Thứ tự ưu tiên: đóng popover → đóng dialog → bỏ chọn tất cả |
| `V` | Board | Chuyển Kanban / Danh sách |
| `I` | Board, có quyền | Mở Import (giống "C" mở Task mới) |
| `↑ / ↓` | Bảng | Di chuyển focus giữa các dòng (roving tabindex, chỉ 1 dòng `tabIndex=0`) |
| `Space` / `X` | Dòng đang focus | Chọn/bỏ chọn |
| `Shift + Space` | Dòng đang focus | Chọn đoạn từ dòng neo |
| `Enter` | Dòng đang focus | Mở TaskDialog |
| `Ctrl/⌘ + A` | Focus trong bảng | Chọn tất cả task đang hiển thị |
Tất cả phím tắt bỏ qua khi focus đang ở INPUT/TEXTAREA/contentEditable (giống `board-view.tsx:400`). Ghi các phím mới vào `shortcuts-modal.tsx`.

ARIA bắt buộc:
- Dialog (Import, xác nhận, chọn dự án): `role="dialog" aria-modal="true" aria-labelledby aria-describedby`; focus vào phần tử đầu tiên có thể thao tác (bước 1: vùng kéo thả; xác nhận xóa: ô nhập); đóng thì **trả focus** về nút đã mở; bẫy focus trong dialog.
- Bảng: `<table aria-label="Danh sách task">`, `aria-sort` trên `<th>`, dòng `aria-selected`, checkbox header có `indeterminate` + `aria-checked="mixed"`.
- Thông điệp trạng thái (đếm chọn, đang import, toast) dùng `aria-live="polite"`; lỗi dùng `role="alert"`.
- Không truyền đạt chỉ bằng màu: quá hạn có icon + `sr-only`, nhãn Import có icon + chữ.
- Tương phản: `text-accent` (#F05922) trên nền trắng ≈ 3.4:1, **chỉ dùng cho chữ ≥ 12px đậm hoặc kèm icon**; nội dung dài dùng `text-foreground`. Chữ trắng trên `bg-kz-navy` đạt AAA.
- Vùng chạm mobile ≥ 44×44px (checkbox thẻ, nút thanh thao tác).

---

## 5. Danh sách component cần tạo / sửa
| File | Mới/Sửa | Props chính |
|---|---|---|
| `src/components/board/board-toolbar.tsx` | Mới | `BoardHeaderBar`, `BoardFilterBar`, `ViewSwitch` (mục 1.4) |
| `src/components/board/project-chooser-dialog.tsx` | Mới (tách từ board-view) | `{ open, title, icon?, projects, onPick, onClose }` |
| `src/components/ui/status-pill.tsx` | Mới | `{ tone: "ok"\|"reuse"\|"warn"\|"dup"\|"error", icon?, children }` |
| `src/components/import/import-dialog.tsx` | Mới | `{ open, project: {id,key,name}, canChangeProject: boolean, onChangeProject(), onOpenChange(b), onImported(summary), onOpenTask(taskId) }` |
| `src/components/import/import-dropzone.tsx` | Mới | `{ file, parsing, error, onFile(f), onClear() }` |
| `src/components/import/import-preview-table.tsx` | Mới | `{ sheet: "tasks"\|"sprints", rows, filter, search, projectId }` |
| `src/components/import/import-summary-cards.tsx` | Mới | `{ summary, active, onToggle(kind) }` |
| `src/components/import/import-result.tsx` | Mới | `{ result, fileName, onOpenTask, onDownloadReport, downloading }` |
| `src/components/import/import-report-excel.ts` | Mới | `buildImportReport(result, meta): Promise<Blob>` |
| `src/components/board/list-view/task-list-view.tsx` | Mới | `{ tasks, projects, isMulti, groupBy, columns, sortBy, sortOrder, onSortChange, selection, onOpenTask, canSelect, projectTags, membersByProject, loading, onClearFilters, emptyKind }` |
| `src/components/board/list-view/task-list-row.tsx` / `task-list-card.tsx` | Mới | `{ task, selected, onToggle(e), onOpen, visibleColumns, projectTag, focused }` |
| `src/components/board/list-view/column-settings.tsx` | Mới | `{ columns, visible, onChange, onReset }` |
| `src/components/board/list-view/group-by-select.tsx` | Mới | `{ value, onChange, isMulti }` |
| `src/components/board/list-view/use-task-selection.ts` | Mới | trả về `{ selectedIds, isSelected, toggle(id, {shift}), setMany(ids, on), selectAllVisible(), selectAllMatching(), clear(), hiddenSelectedIds, anchorId }` |
| `src/components/board/list-view/bulk-action-bar.tsx` | Mới | `{ selectedTasks, hiddenCount, projectsById, permissionsByProject, sharedMembers, labels, sprints, busy, onPick(field, value), onDelete(), onClear() }` |
| `src/components/board/list-view/bulk-field-popovers.tsx` | Mới | 1 popover/trường, `{ field, currentValues, options, onConfirm(value) }` |
| `src/components/board/list-view/bulk-confirm-dialog.tsx` | Mới | `{ mode: "edit"\|"delete", summaryText, willApply, unchanged, skipped: {key, reason}[], hiddenCount, busy, onConfirm(), onCancel() }` |
| `src/components/board/list-view/bulk-result-toast.tsx` | Mới | `{ message, tone, undo?: { onUndo(), seconds: 10 }, autoHideMs, onClose }` |
| `src/app/board/board-view.tsx` | Sửa | dùng `board-toolbar`, đọc `?view=list`, state import + selection, ẩn tab trạng thái mobile ở Danh sách |
| `tailwind.config.ts`, `src/app/globals.css` | Sửa | token `kz.*`, `--kz-ink`, `--kz-warn-ink` (mục 0.2) |
| `src/components/desktop/shortcuts-modal.tsx` | Sửa | thêm V, I, phím Danh sách |

---

## 6. Copy tổng hợp (tiếng Việt)
| Vị trí | Chuỗi |
|---|---|
| Nút toolbar | Import · Task mới · Kanban · Danh sách · Nhóm theo · Cột · Xóa lọc ({n}) |
| Nhóm theo | Không nhóm · Trạng thái · Sprint · Người thực hiện · Dự án |
| Giá trị trống | — · Chưa giao · Không sprint |
| Import header | Import Sprint & Task · Vào dự án: {KEY} {Tên} · Đổi dự án |
| Stepper | Chọn file · Xem trước · Kết quả |
| Bước 1 | Kéo thả file vào đây hoặc chọn file từ máy · Thả file để tải lên · Hỗ trợ .xlsx, .csv · Tối đa 5MB · 500 task và 50 sprint/lần · Chưa có file mẫu? · Tải file mẫu (.xlsx) · Đang đọc file… · Bỏ file · Kiểm tra dữ liệu · Đang kiểm tra… |
| Bước 2 | Mới / sẽ tạo · Dùng lại / sprint cũ · Trùng / bỏ qua · Lỗi / bỏ qua · Cảnh báo / vẫn nhập · Tất cả · Hợp lệ · Tìm theo tên · Chọn file khác · Import {N} dòng hợp lệ · Đang import {N} dòng… · Vui lòng không đóng cửa sổ này. |
| Bước 3 | Import hoàn tất · Trùng lặp ({n}) · Trùng với task đã có ({n}) · Trùng trong file ({n}) · Dòng lỗi ({n}) · Tải báo cáo (.xlsx) · Đang tạo báo cáo… · Import file khác · Đi tới Board |
| Đóng giữa chừng | Đóng hộp thoại? Dữ liệu đã đọc từ file sẽ bị bỏ. · Ở lại · Đóng |
| Thanh hàng loạt | Đã chọn {n} task · {k} đang bị ẩn bởi bộ lọc · Trạng thái · Ưu tiên · Loại · Người thực hiện · Sprint · Hạn chót · Story points · Nhãn · Xóa · Bỏ chọn (Esc) |
| Popover | Bỏ người thực hiện · Không sprint · Xóa hạn chót · Xóa story points · Thêm nhãn · Gỡ nhãn · Tiếp tục · (hiện tại) · Đang có nhiều giá trị khác nhau |
| Xác nhận sửa | Xác nhận thay đổi · Sẽ cập nhật · Không thay đổi · Bỏ qua · Áp dụng cho {n} · Đang áp dụng… · Hủy |
| Xác nhận xóa | Xóa vĩnh viễn {n} task? · Gõ {n} để xác nhận · Xóa {n} task · Thao tác này KHÔNG THỂ hoàn tác. |
| Toast | Đã cập nhật {a} · Không thay đổi {b} · Bỏ qua {c} (không có quyền) · Hoàn tác ({s}) · Đã hoàn tác {n} task · Không hoàn tác được: {lý do} · Đã xóa {n} |
| Trống | Chưa có task nào · Không có task khớp bộ lọc · Xóa bộ lọc |

---

## 7. Responsive & Dark mode
- Breakpoint: `< sm` (mobile) toolbar rút gọn icon; `< md` Danh sách dùng thẻ; `md–lg` bảng ẩn mặc định cột Nhãn, Cập nhật lúc; `≥ xl` hiện đủ.
- Dialog Import mobile toàn màn hình; bảng xem trước cuộn ngang, cột Dòng + Kết quả dính trái; thẻ thống kê 2 cột (thẻ thứ 5 chiếm `col-span-2`).
- Dark (mặc định) và Light (`data-theme="light"`) phải được kiểm tra **cả hai** cho: ViewSwitch active, chip lọc nhanh active, nhãn Import (Mới/Dùng lại dùng `--kz-ink`), Cảnh báo (`--kz-warn-ink`), dòng đã chọn (`bg-accent-subtle` tự đổi theo theme).
- Thanh thao tác hàng loạt giữ nền `#251C53` ở cả 2 theme; ở dark thêm `border-white/10` để tách khỏi nền `#090B10`.

---

## 8. Checklist bàn giao cho dev
- [ ] Thêm token `kz.*`, `--kz-ink`, `--kz-warn-ink`; không dùng `red-*` / `rose-*` / hex đỏ ở file mới (grep trước khi PR).
- [ ] Tách `board-toolbar.tsx`; board-view không thay đổi hành vi Kanban hiện có (C, /, N vẫn chạy).
- [ ] Nút Import: viền cam, bên trái "Task mới", ẩn khi thiếu cả `tasks.create` và `sprints.create`; mobile icon-only có `aria-label`.
- [ ] Nhiều dự án → hộp "Import vào dự án" (chỉ dự án có quyền); 1 dự án → mở thẳng.
- [ ] Dialog 3 bước: kích thước cố định, stepper đúng 3 trạng thái, không đóng được khi đang import.
- [ ] Bước 1: đủ 7 lỗi file ở bảng 2.3; link file mẫu tải được.
- [ ] Bước 2: 5 thẻ = bộ lọc; tab Tasks/Sprints; giá trị mặc định hiển thị "(mặc định)"; ô lỗi tô cam; link mã task cũ mở tab mới.
- [ ] Bước 3: khối trùng có chip mã task (mở TaskDialog) + dòng trùng trong file kèm dòng gốc; tải báo cáo; Đi tới Board.
- [ ] Thông báo chuông và báo cáo `.xlsx` khớp số liệu với màn Kết quả.
- [ ] ViewSwitch desktop + mobile, `?view=list` + localStorage, giữ nguyên bộ lọc khi đổi.
- [ ] Bảng: đủ cột, cột Dự án chỉ khi ≥ 2 dự án, quá hạn cam + icon, header sort có `aria-sort`, nhóm thu gọn + dòng tổng, ẩn/hiện cột nhớ theo user.
- [ ] Chọn: checkbox, Shift-click, chọn tất cả + "Chọn tất cả N task khớp bộ lọc", chọn theo nhóm, chỉ báo task ẩn, Esc, giới hạn 200.
- [ ] Thanh thao tác: đúng thứ tự, `aria-disabled` + tooltip lý do, Sprint/Nhãn chỉ khi 1 dự án, Người TH = giao các tập thành viên.
- [ ] Hộp xác nhận sửa (3 con số + danh sách bỏ qua) và xóa (gõ số, cảnh báo mất dữ liệu, bỏ qua Ticket KH).
- [ ] Toast Hoàn tác 10s, dừng đếm khi hover/focus; xóa không có Hoàn tác.
- [ ] Mobile: thẻ, nhấn giữ 450ms vào chế độ chọn, thanh đáy có safe-area.
- [ ] Trạng thái: loading skeleton, trống, không khớp lọc, lỗi, Viewer.
- [ ] Phím V, I, Esc, ↑↓, Space, Enter, Ctrl+A; cập nhật shortcuts-modal.
- [ ] Kiểm tra cả dark và light; tab bằng bàn phím đi hết toolbar → bảng → thanh thao tác.

---

## 9. Giả định & câu hỏi cần chốt
| # | Nội dung | Đề xuất của des |
|---|---|---|
| Q1 | Chọn đúng 1 task, không có task bị bỏ qua: vẫn hiện hộp xác nhận sửa? | Bỏ qua hộp xác nhận, áp dụng ngay + toast Hoàn tác (nhanh như sửa trong modal) |
| Q2 | File CSV có import Sprint không? | Không: CSV chỉ chứa Task (1 sheet) |
| Q3 | Sort theo cột chỉ có ở Danh sách (Trạng thái, Người TH, Sprint, Loại, Dự án, Cập nhật) khi quay về Kanban | Kanban coi như "Kéo thả" |
| Q4 | Đổi sang Kanban có giữ lựa chọn không? | Không, xóa lựa chọn |
| Q5 | Task liên kết Ticket KH khi xóa | Bỏ qua (theo quyết định đã chốt) |
| Q6 | Nhóm mặc định của Danh sách | Theo Trạng thái |

---

## ĐÃ CHỐT VỚI NGƯỜI YÊU CẦU (2026-12-04)
Người yêu cầu đồng ý toàn bộ đề xuất:
1. Chọn đúng 1 task và không có task bị bỏ qua → áp dụng ngay, không hiện hộp xác nhận (vẫn có toast Hoàn tác).
2. File CSV chỉ chứa Task.
3. Sắp xếp theo cột chỉ ở Danh sách; quay về Kanban → sắp xếp "Kéo thả" (MANUAL).
4. Chuyển sang Kanban → xóa lựa chọn.
5. Sửa nhãn Bug trên thẻ Kanban (`src/components/board/task-card.tsx` ~dòng 138) từ `rose-500` sang cam KZTEK `#F05922` trong nhánh này.
6. Các giả định của designer (chọn tất cả theo nhóm đang mở, giới hạn 200 task, giữ lựa chọn sau khi sửa, bỏ qua task có Ticket khi xóa, nhóm mặc định theo Trạng thái, xuất Excel để sau) được giữ nguyên.
