# QA Test Report — Cập nhật Vòng đời Công việc (`CANCELLED` & `startedAt`)

> **Ngày kiểm thử:** 2026-12-01 | **Người thực hiện:** QA Engineer (L5)  
> **Plan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`  
> **Tài liệu nguồn:** `docs/specs/AC-task-lifecycle-updates.md` | `docs/tech/TDD-task-lifecycle-updates.md` | `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md`  
> **Môi trường kiểm thử thực tế:** Next.js 16.3.1 (`http://localhost:3000`) + PostgreSQL 17 + Edge Headless (Playwright 1.65.1)  
> **Kết luận tổng quan:** ✅ **PASS — ĐỦ ĐIỀU KIỆN SIGN-OFF** (17/17 E2E + API + DB checks PASS; 10/10 Unit tests PASS; 0 P0/P1 bug; 0 console/page errors)

---

## 1. Tóm tắt Kết quả Kiểm thử

| Hạng mục | Số lượng | Pass | Fail | Ghi chú |
|---|---:|---:|---:|---|
| Unit Tests (`npx tsx --test tests/unit/task-lifecycle.test.ts`) | 10 | 10 | 0 | `parseOptionalDateInput`, `resolveTaskLifecycleTransition` |
| API & PostgreSQL DB Verification (`QA-API-01`..`QA-API-08`) | 8 | 8 | 0 | Phủ US-01..US-05, EC-02..EC-05, EC-08, EC-10, EC-11 |
| Playwright Real-App E2E (`QA-E2E-01`..`QA-E2E-09`) | 9 | 9 | 0 | Phủ UI Kanban, `TaskDialog`, `/my-work`, Drag & Drop, `VIEWER`, R14 |
| **Tổng cộng** | **27** | **27** | **0** | **100% PASS — Dữ liệu `[TEST]` đã cleanup về `0`** |

---

## 2. Ma trận Test Cases & Kết quả Thực thi (100% US-01..US-05 & EC-01..EC-11)

### 2.1. Kiểm thử API & PostgreSQL 17 (Real App)

| ID | Tham chiếu AC / EC | Kịch bản kiểm thử | Kết quả | Bằng chứng / Ghi chú |
|---|---|---|---|---|
| `QA-API-01` | US-01 S5, EC-10 | Gọi cả 2 endpoint `PATCH /api/tasks/[id]` và `PATCH /api/projects/[pid]/tasks/[id]` chuyển `CANCELLED` với `cancelReason` thiếu / `""` / `"   "` / `"ab"` / `> 1000` ký tự | ✅ PASS | Cả 2 endpoint trả `400 Bad Request` kèm thông báo tiếng Việt; DB giữ nguyên `TODO`. |
| `QA-API-02` | EC-11, US-04 S6 | `POST /api/projects/[pid]/tasks`: tạo `CANCELLED` thiếu lý do → `400`; đủ lý do → `201` (`cancelledAt != null`); tạo `IN_PROGRESS` trống `startedAt` → auto-fill; tạo `TODO` với `startedAt` custom → lưu đúng ISO | ✅ PASS | DB lưu chính xác từng trường hợp. |
| `QA-API-03` | US-01 S7, US-04 S8, EC-08 | User `test_viewer@test.internal` (role `VIEWER` trong project `[TEST]`) gọi `PATCH` hủy task, khôi phục task, và sửa `startedAt` | ✅ PASS | API trả `403 Forbidden` cho cả 3 thao tác. |
| `QA-API-04` | US-04 S8 | Gửi `startedAt: "invalid-date-string"` lên `PATCH` | ✅ PASS | API trả `400 Bad Request`. |
| `QA-API-05` | EC-02 | Cập nhật `description` trên task đang `CANCELLED` (không gửi `cancelReason`) → giữ nguyên `cancelReason` & `cancelledAt`; gửi `cancelReason: ""` → `400` | ✅ PASS | Bảo toàn dữ liệu hủy, chặn xóa rỗng lý do. |
| `QA-API-06` | US-01 S2, EC-03 | `DONE` → `CANCELLED` xóa `completedAt = null`, gán `cancelledAt`; `CANCELLED` → `DONE` gán `completedAt != null`, xóa `cancelledAt = null` & `cancelReason = null` | ✅ PASS | Đồng bộ trạng thái terminal chính xác. |
| `QA-API-07` | US-04 S1, S2, EC-04, EC-05 | `TODO` (`null`) → `IN_PROGRESS` (auto-fill `T1`) → `TODO` (giữ `T1`) → `IN_PROGRESS` (không ghi đè `T1`); xóa `startedAt: null` khi đang ở `IN_PROGRESS` → giữ `null` | ✅ PASS | Không ghi đè `T1`; tôn trọng xóa tay về `null`. |
| `QA-API-08` | US-03 S1..S6 | Kiểm tra công thức Overdue, Urgent & KPI trên `/dashboard`, `/reports`, `/sprints`, `/my-work`, `/me/stats`, và project 100% `CANCELLED` (`QAZERO`) | ✅ PASS | `QATEST`: `totalTasks = 5`, `completionRate = 40%`, `overdueTasks = 1`, `urgentTasks = 1`; `QAZERO`: `completionRate = 0` (không `NaN`/`Infinity`). |

### 2.2. Kiểm thử Giao diện Thực tế E2E (Playwright Edge Headless)

| ID | Tham chiếu AC / EC | Kịch bản kiểm thử trên trình duyệt thật | Kết quả | Bằng chứng Screenshot |
|---|---|---|---|---|
| `QA-E2E-01` | US-02 S1, US-05 S1 | Mở `/board` mặc định 5 cột: task `CANCELLED` ẩn hoàn toàn; task legacy (`startedAt = null`, `cancelReason = null`) hiển thị bình thường | ✅ PASS | `docs/qa/screenshots/qa-board-default.png` |
| `QA-E2E-02` | US-02 S2, US-03 S7, R14 | Nhấn phím tắt `Alt+H` bật danh sách `Đã hủy`, kiểm tra bảng Auto Size `*` lấp đầy khung (`≥ 95%`), mở `TaskDialog` task `CANCELLED` quá hạn → không hiện nhãn `"Quá hạn"` | ✅ PASS | `docs/qa/screenshots/qa-board-cancelled-alt-h.png` |
| `QA-E2E-03` | US-01 S1, S3, US-02 S3 | Trong `TaskDialog`, chọn `Đã hủy`, nhập `"ab"` → bị chặn + báo lỗi `tối thiểu 3 ký tự`; nhập lý do hợp lệ + nhấn `Ctrl+S` → lưu DB; khôi phục về `TODO` → xóa `cancelReason` & `cancelledAt` | ✅ PASS | `docs/qa/screenshots/qa-cancel-validation.png` |
| `QA-E2E-04` | US-04 S7, EC-04 | Nhập `startedAt > dueDate` → hiện cảnh báo mềm `"Ngày bắt đầu sau hạn chót"` nhưng vẫn lưu thành công; bấm nút `X` xóa `startedAt` khi đang `IN_PROGRESS` → DB lưu `null` | ✅ PASS | `docs/qa/screenshots/qa-soft-warning.png` |
| `QA-E2E-05` | US-02 S4 | Chọn bộ lọc thời gian `Quá hạn` trên `/board` → chỉ hiện task mở quá hạn, loại trừ task `CANCELLED` quá hạn | ✅ PASS | Verified DOM text |
| `QA-E2E-06` | US-03 S3 | Mở `/my-work`: mặc định ẩn task `CANCELLED`; bật chip `Đã hủy` mới hiển thị để xem lại | ✅ PASS | `docs/qa/screenshots/qa-my-work-cancelled.png` |
| `QA-E2E-07` | US-01 S7, EC-08 | Đăng nhập `test_viewer@test.internal`, mở `TaskDialog` trên `/board` → nút `Lưu thay đổi` và input `startedAt` đều bị vô hiệu hóa (`disabled`) | ✅ PASS | `docs/qa/screenshots/qa-viewer-disabled.png` |
| `QA-E2E-08` | Stability Gate | Kiểm tra `console.error` và `pageerror` xuyên suốt phiên E2E | ✅ PASS | `0` console errors, `0` page errors |
| `QA-E2E-09` | US-04 S1, Regression | Kéo thả card từ cột `CẦN LÀM` sang `ĐANG THỰC HIỆN` trên `/board` → task chuyển `IN_PROGRESS`, DB tự động ghi `startedAt != null` | ✅ PASS | Verified DB `startedAt` |

### 2.3. Kiểm thử Unit Tests (Regression)

```
▶ parseOptionalDateInput
  ✔ handles undefined, null, empty string, valid ISO, and invalid string
▶ resolveTaskLifecycleTransition — CANCELLED & cancelReason
  ✔ US-01 S1: requires cancelReason >= 3 chars when transitioning to CANCELLED
  ✔ EC-03: DONE -> CANCELLED clears completedAt, CANCELLED -> DONE sets completedAt and clears cancelReason
  ✔ EC-02: updating another field on CANCELLED task preserves cancelReason & cancelledAt unless empty reason passed
  ✔ EC-11: CREATE with status CANCELLED requires valid cancelReason
▶ resolveTaskLifecycleTransition — startedAt
  ✔ US-04 S1: auto-fills startedAt when transitioning to IN_PROGRESS and currentStartedAt is null
  ✔ US-04 S2 & EC-05: does NOT overwrite existing startedAt when transitioning to IN_PROGRESS
  ✔ US-04 S3: manual startedAt takes priority over auto-fill
  ✔ EC-04: clearing startedAt to null while ALREADY in IN_PROGRESS keeps null (does not re-fill)
  ✔ US-04 S6: CREATE in IN_PROGRESS auto-fills when empty, keeps custom when provided
ℹ tests 10 | pass 10 | fail 0
```

---

## 3. Kiểm tra Quy chuẩn Giao diện (Rule R14) & Dữ liệu Test

- **Center Vertical:** Các nút (`Đã hủy`, `Lưu thay đổi`, `Now`, `X`) và hàng bảng danh sách đã hủy căn giữa trục dọc chuẩn.
- **Keyboard Shortcuts:** `Alt+H` trên `/board` (khi focus ngoài input) và `Ctrl+S` trong `TaskDialog` hoạt động chính xác.
- **DataGrid Star Sizing (`*`):** Bảng công việc đã hủy lấp đầy khung chứa (`≥ 95%` chiều rộng container).
- **Cleanup dữ liệu test:** Toàn bộ `[TEST]` projects, sprints, tasks, activities và user `test_viewer@test.internal` đã được xóa sạch sau khi test xong (`projects=0, users=0, tasks=0`).
- **Lưu ý theo dõi (Minor từ UX-001):** `MyWorkView` mở `TaskDialog` với `canEdit = true` ở UI, nhưng API backend đã chặn `VIEWER` trả `403 Forbidden` (đã xác nhận qua `QA-API-03`).

---

## 4. Verification Gate

```
Verification run: 2026-12-01 12:06 — http://localhost:3000 (Next.js 16.3.1 + PostgreSQL 17)
Test case cuối đã chạy: QA-E2E-08 (Console & Runtime Error Gate) & Cleanup Verification
Kết quả: PASS — 17/17 E2E+API+DB PASS, 10/10 Unit Tests PASS, 0 console/page errors, cleanup COUNT=0
```
