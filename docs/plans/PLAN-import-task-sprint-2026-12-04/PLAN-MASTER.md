---
task: import-task-sprint
created: 2026-12-04
updated: 2026-12-04
status: in-progress
workflow: WF-FEATURE
priority: P1
branch: feature/board-import-list-view  # làm chung 1 nhánh, 1 PR với PLAN-board-list-view-bulk-edit
---

# PLAN MASTER: Import Sprint & Task từ Excel/CSV vào Board công việc

## Mô tả
Cho phép người dùng nhập hàng loạt **Sprint và Task cùng lúc** từ file Excel (`.xlsx`) hoặc CSV vào một dự án, thao tác tại **Board công việc** (`/board`). Có bước xem trước và kiểm tra, phát hiện trùng, thống kê đầy đủ kết quả và cho tải báo cáo.

## Nguồn yêu cầu
- Yêu cầu gốc: "Tạo nhánh mới và đề xuất bổ sung tính năng import task và SPRINT vào hệ thống".
- Các quyết định đã chốt với người yêu cầu:
  1. Import **cả Sprint và Task trong cùng một file** (2 sheet).
  2. Dữ liệu **trùng thì không tạo**, nhưng phải **thống kê lại hết và hiển thị trong thông báo kết quả**.
  3. **Không** làm chế độ cập nhật task cũ.
  4. **Trạng thái mặc định** của task là **«Cần làm» (TODO)**.
  6. Cột **Loại** dùng tên trên Board: Công việc / Tính năng / Lỗi phát sinh / Hạng mục lớn (Epic).
  5. Nút Import nằm tại **Board công việc** (không đặt ở trang Sprints).
- Agent chain: des → dev → tester → leader. Nếu có lỗi thì quay lại dev.

## Phạm vi
| Làm lần này | Không làm |
|---|---|
| File mẫu, upload `.xlsx`/`.csv`, xem trước và kiểm tra, import, thống kê trùng, thông báo kết quả, báo cáo `.xlsx` | Cập nhật task cũ, hoàn tác import, lịch sử import, import từ Jira/Trello |

---

## 1. File mẫu
- File: `public/templates/kztek-import-task-sprint.xlsx`
- Script tạo file: `scripts/generate-import-template.js`
- Lệnh tạo: `node scripts/generate-import-template.js`

| Sheet | Nội dung |
|---|---|
| Hướng dẫn | Logo KZTEK, giải thích từng cột, các lưu ý |
| Sprints | Tên sprint *, Mục tiêu, Ngày bắt đầu, Ngày kết thúc, Trạng thái (Lên kế hoạch / Đang chạy / Hoàn thành) |
| Tasks | Tiêu đề *, Mô tả, Loại, Trạng thái, Ưu tiên, Story points, Người thực hiện, Sprint, Hạn chót, Nhãn, Subtasks, Người liên hệ, SĐT liên hệ |
| Danh mục (ẩn) | Nguồn dữ liệu cho các ô chọn từ danh sách |

- Cột Trạng thái dùng đúng tên trên Board (`src/lib/constants.ts`): Tồn đọng (Backlog) / **Cần làm** / Đang thực hiện / Đang xét duyệt / Hoàn thành. **Bỏ trống thì mặc định «Cần làm».**
- Tiêu đề cột bắt buộc nền cam, cột còn lại nền navy. Có ô chọn từ danh sách, kiểm tra ngày và story points, cột SĐT định dạng Text.
- Cột Loại dùng đúng tên trên Board (`TASK_TYPES`): Công việc / Tính năng / Lỗi phát sinh / Hạng mục lớn (Epic). Bỏ trống thì mặc định «Công việc». (Đã chốt 2026-12-04)

## 2. Luồng sử dụng (Board công việc)
- Nút **Import** (viền cam) đặt cạnh nút "Task mới" trong `src/app/board/board-view.tsx`, chỉ hiện khi người dùng có quyền `tasks.create` hoặc `sprints.create`.
- Board đang xem **nhiều dự án** thì hiện hộp chọn dự án đích trước (dùng lại cách làm của "Tạo task trong dự án").
- Hộp thoại có 3 bước:
  1. **Chọn file:** kéo thả `.xlsx`/`.csv` (tối đa 5MB), nút tải file mẫu, báo lỗi ngay nếu sai sheet hoặc sai dòng tiêu đề.
  2. **Xem trước:**
     - thẻ thống kê (mới / dùng lại / trùng / lỗi / cảnh báo);
     - bộ lọc nhanh;
     - bảng từng dòng có nhãn trạng thái và lý do;
     - nút "Import N dòng hợp lệ".
  3. **Kết quả:** thống kê đầy đủ, nút tải báo cáo `.xlsx`, nút "Đi tới Board".
- Sau khi import, Board tự cập nhật realtime.

## 3. Quy tắc kiểm tra
**Sprints**
| Cột | Quy tắc | Khi sai |
|---|---|---|
| Tên sprint | 2–100 ký tự | ❌ |
| Mục tiêu | ≤ 300 ký tự | ❌ |
| Ngày bắt đầu / kết thúc | dd/mm/yyyy hoặc ô kiểu Ngày; kết thúc ≥ bắt đầu | ❌ |
| Trạng thái | Lên kế hoạch / Đang chạy / Hoàn thành (nhận cả PLANNING / ACTIVE / COMPLETED) | Trống thì lấy mặc định PLANNING; sai thì ❌ |

**Tasks**
| Cột | Quy tắc | Khi sai |
|---|---|---|
| Tiêu đề | 1–200 ký tự | ❌ |
| Mô tả | ≤ 5000 ký tự | ❌ |
| Loại | Công việc / Tính năng / Lỗi phát sinh / Hạng mục lớn (Epic) theo `TASK_TYPES`; nhận cả Task / Story / Bug / Epic | Trống thì TASK (Công việc); sai thì ❌ |
| Trạng thái | Nhận cả tên mới, tên cũ ("Chờ làm", "Đang làm", "Review", "Backlog") và mã tiếng Anh | **Trống thì TODO (Cần làm)**; sai thì ❌ |
| Ưu tiên | Thấp / Trung bình / Cao / Khẩn cấp | Trống thì MEDIUM; sai thì ❌ |
| Story points | Số nguyên 0–100 | ❌ |
| Người thực hiện | Tìm theo email trước, rồi họ tên, chỉ trong thành viên dự án | ⚠️ Không tìm thấy hoặc trùng tên nhiều người: để trống |
| Sprint | Có trong file hoặc đã có trong dự án | ❌ |
| Hạn chót | dd/mm/yyyy | ❌ |
| Nhãn | Cách nhau bằng dấu phẩy, tối đa 20 nhãn (vượt thì ❌) | ⚠️ Nhãn chưa có thì tạo mới |
| Subtasks | Cách nhau bằng `;`, tối đa 50 subtask, mỗi subtask ≤ 200 ký tự | ❌ |
| Người liên hệ / SĐT | ≤ 120 / ≤ 50 ký tự | ❌ |

**Khi gặp lỗi:** dòng ❌ bị loại, các dòng hợp lệ vẫn được nhập. Phần ghi dữ liệu chạy trong **một transaction**, lỗi hệ thống giữa chừng thì không ghi gì.

## 4. Xử lý trùng và thống kê
So trùng theo tên đã chuẩn hoá: bỏ khoảng trắng thừa, không phân biệt hoa/thường.

| Mã | Loại trùng | Xử lý | Thông tin hiển thị |
|---|---|---|---|
| `SPRINT_DUP_FILE` | Sprint trùng trong file | Bỏ qua dòng sau | "Trùng với dòng X" |
| `SPRINT_EXISTS` | Sprint đã có trong dự án | Dùng lại sprint cũ, không ghi đè | ⚠️ nếu mục tiêu hoặc ngày khác sprint cũ |
| `TASK_DUP_FILE` | Task trùng (tiêu đề + sprint) trong file | Bỏ qua dòng sau | "Trùng với dòng X" |
| `TASK_EXISTS` | Task trùng (tiêu đề + sprint) đã có trong dự án | Bỏ qua | Mã task cũ (KZ-12) kèm link |

**Thông báo kết quả** hiện trong hộp thoại và được lưu vào chuông thông báo của người import:
```
Import hoàn tất — file "ke-hoach-thang12.xlsx"
SPRINT: 2 tạo mới · 1 dùng lại · 1 trùng trong file (bỏ qua)
TASK:   30 tạo mới · 6 trùng (bỏ qua) · 2 lỗi (bỏ qua)
  ├ Trùng với task đã có (4): KZ-12, KZ-15, KZ-18, KZ-21
  └ Trùng trong file (2): dòng 14, dòng 27
Đã tạo 3 nhãn mới · 3 task chưa có người thực hiện
```
**Báo cáo `.xlsx`** gồm 3 sheet:
- **Tổng hợp:** các con số như trong thông báo.
- **Chi tiết:** Sheet, Dòng, Tên, Kết quả, Lý do, Mã task.
- **Trùng lặp:** các dòng trùng và đối tượng bị trùng.

Import cùng một file 2 lần thì lần 2 ra **0 task mới**.

## 5. API
`POST /api/projects/[projectId]/import`
- Body: `{ fileName, sprints[], tasks[], dryRun }`. Mỗi dòng mang theo số dòng gốc trong file.
- `dryRun=true`: chỉ kiểm tra và phân loại, trả về thống kê cùng trạng thái từng dòng.
- `dryRun=false`:
  - server kiểm tra lại từ đầu, không tin dữ liệu client;
  - ghi trong 1 transaction theo thứ tự: nhãn → sprint → task (cấp `number` và `position` theo lô) → Activity "đã tạo task này (import)".
- Sau khi ghi:
  - phát `SPRINT_CHANGED` và `TASKS_IMPORTED`;
  - gửi **một thông báo gộp cho mỗi người được giao việc**;
  - tạo thông báo kết quả cho người import.
- Response: `{ summary, sprints[], tasks[] }`, mỗi dòng có kết quả, mã trùng/lỗi và lý do (`ImportApiResponse`).
- Giới hạn: 500 task và 50 sprint mỗi lần; áp dụng rate-limit; làm sạch mô tả bằng `src/lib/sanitize.ts`.

## 6. Phân quyền
- (Đã chốt) **Ai tạo được task, sprint thì người đó import được**, không có quyền riêng cho Import. Vẫn chặn Viewer và người ngoài dự án.
- Dòng task cần `tasks.create`, dòng sprint mới cần `sprints.create`; thiếu quyền nào thì chỉ các dòng loại đó bị ❌.
- Nhãn mới: ai import được task thì tạo được nhãn (khớp API tạo nhãn).
- Dòng ví dụ trong file mẫu giữ nguyên: kiểm tra theo tên, đã có rồi thì không tạo nữa.

## 7. File dự kiến
| File | Vai trò |
|---|---|
| `scripts/generate-import-template.js` | Script tạo file mẫu (đã có) |
| `public/templates/kztek-import-task-sprint.xlsx` | File mẫu |
| `src/lib/import/mapping.ts` | Ánh xạ nhãn sang mã, đọc ngày, chuẩn hoá tên |
| `src/lib/import/validate.ts` | Kiểm tra và phát hiện trùng (hàm thuần, dùng chung client và server) |
| `src/lib/import/parse-file.ts` | Đọc `.xlsx`/`.csv` ở trình duyệt |
| `src/app/api/projects/[projectId]/import/route.ts` | API dryRun và import |
| `src/components/import/import-dialog.tsx` | Hộp thoại 3 bước |
| `src/components/import/import-report-excel.ts` | Xuất báo cáo (dùng lại `excel-common.ts`) |
| `src/app/board/board-view.tsx` | Gắn nút Import và hộp chọn dự án |
| `src/lib/task-description.ts` | Giữ nguyên văn mô tả từ file, đổi mô tả sang văn bản thuần |

---

## Phases & Steps

### Phase 1: Thiết kế (des)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 1.1 | Nút Import trên toolbar Board (desktop + mobile), hộp chọn dự án khi xem nhiều dự án | des | ✅ |
| 1.2 | Hộp thoại 3 bước: chọn file, xem trước (thẻ thống kê, bộ lọc, bảng dòng), kết quả (khối thống kê trùng) | des | ✅ |
| 1.3 | Mẫu thông báo kết quả, thông báo gộp cho người được giao việc, giao diện báo cáo `.xlsx` | des | ✅ |
| 1.4 | Bàn giao đặc tả: màu KZTEK, trạng thái loading / rỗng / lỗi, dark mode | des | ✅ |

### Phase 2: Hiện thực (dev)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 2.1 | `npm install`; quyền Import theo `tasks.create` / `sprints.create` | dev | ✅ |
| 2.2 | `mapping.ts`, `parse-file.ts`, `validate.ts` (4 loại trùng, trạng thái trống thì TODO) | dev | ✅ |
| 2.3 | API import (dryRun, transaction, giới hạn, quyền, realtime, thông báo gộp, thông báo kết quả) — chưa chạy với DB thật (Phase 3) | dev | ✅ |
| 2.4 | `import-dialog.tsx` + gắn vào `board-view.tsx` — chưa mở thử trên trình duyệt (Phase 3) | dev | ✅ |
| 2.5 | `import-report-excel.ts` | dev | ✅ |
| 2.6 | Tạo lại file mẫu bằng script | dev | ✅ |

### Phase 3: Kiểm thử (tester)
> Đã thử với Prisma giả lập và trình duyệt headless. Chưa thử trên PostgreSQL thật, realtime giữa hai tab, gửi email/Zalo/Discord thật.

| # | Bước | Agent | Status |
|---|------|-------|--------|
| 3.1 | `tsc --noEmit`, `npm run lint` | tester | ✅ |
| 3.2 | Script thử hàm thuần: ánh xạ, đọc ngày, chuẩn hoá, 4 loại trùng | tester | ✅ |
| 3.3 | Tình huống: import 2 lần, chỉ sprint, chỉ task, CSV, 500/501 dòng, sprint không tồn tại, người thực hiện không tìm thấy, thiếu quyền, Board nhiều dự án | tester | ✅ |
| 3.4 | Đối chiếu số liệu giữa thông báo và báo cáo `.xlsx` | tester | ✅ |

### Phase 4: Nghiệm thu (leader)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 4.1 | Đối chiếu 5 quyết định đã chốt | leader | ✅ |
| 4.2 | Review kiến trúc: logic dùng chung, transaction, không lỗi trùng số task (P2002), không gửi tràn thông báo | leader | ✅ |
| 4.3 | Review bảo mật: kiểm tra quyền ở server, giới hạn file và số dòng, làm sạch nội dung | leader | ✅ |
| 4.4 | Kiểm tra màu KZTEK (không dùng đỏ tươi), kết luận Đạt / Chưa đạt | leader | ✅ |

### Phase 5: Bàn giao
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 5.1 | Commit, push, tạo PR (khi được đồng ý) | main | ⬜ |
