# QA Test Report — Cập nhật Vòng đời Công việc (`CANCELLED` & `startedAt`)

> **Ngày kiểm thử:** 2026-12-01 | **Người thực hiện:** QA Engineer (L5)  
> **Plan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md`  
> **Step:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-3.2-qa-testing.md`  
> **Môi trường kiểm thử thực tế:** Next.js 16.3.1 (Turbopack) + PostgreSQL 17 (`http://localhost:3000`), Microsoft Edge Headless (Playwright 1.65.1)  
> **Tài liệu tham chiếu:** `docs/specs/AC-task-lifecycle-updates.md` | `docs/tech/TDD-task-lifecycle-updates.md` | `docs/ux-review/UX-REVIEW-task-lifecycle-updates.md`  
> **Kết luận tổng quan:** ✅ **PASS (8/8 E2E Suites + 10/10 Unit Tests — 0 P0/P1 Bugs Open)**

---

## 1. Tóm tắt Kết quả Kiểm thử

| Hạng mục | Phạm vi | Số lượng | Kết quả | Ghi chú |
|---|---|---|---|---|
| **Unit Tests (`tests/unit/task-lifecycle.test.ts`)** | `parseOptionalDateInput`, `resolveTaskLifecycleTransition` (`CANCELLED`, `cancelReason`, `startedAt`) | 10 tests / 3 suites | ✅ **10/10 PASS** | `npx tsx --test tests/unit/task-lifecycle.test.ts` (206ms) |
| **Real-App E2E + API + DB (`TC-01`..`TC-08`)** | Playwright UI + REST API + PostgreSQL 17 verification | 8 test suites | ✅ **8/8 PASS** | 0 console errors, 0 page errors |
| **Dọn dẹp dữ liệu test (`[TEST-QA-*]`, `test_viewer_*`)** | Project, Sprint, Task, Member, User | 100% | ✅ **COUNT = 0** | Đã xóa sạch và tắt server nền sau test |

---

## 2. Chi tiết Test Cases & Bằng chứng Thực thi (Phủ 100% US-01..US-05 & EC-01..EC-11)

| Test Case | Coverage (US / EC) | Kịch bản & Thao tác thực tế | Kết quả mong đợi | Kết quả thực tế & Bằng chứng | Trạng thái |
|---|---|---|---|---|---|
| **TC-01** | US-01 (S4, S5), EC-10, EC-11 | Gọi `PATCH /api/tasks/[id]`, `PATCH /api/projects/[pid]/tasks/[id]` và `POST /api/projects/[pid]/tasks` với `status: "CANCELLED"` kèm `cancelReason` thiếu / `"   "` / `"ab"` (< 3 ký tự) / 1001 ký tự (> 1000 ký tự). | Cả 3 endpoint đều trả HTTP `400 Bad Request`; DB giữ nguyên trạng thái `TODO`. | Cả 2 `PATCH` và `POST` đều trả `400`; query DB xác nhận `status === "TODO"`. | ✅ **PASS** |
| **TC-02** | US-01 (S1, S3), US-03 (S7) | Mở `TaskDialog` của task quá hạn `T1` (`TODO`, `URGENT`, `dueDate < today`). Verify nhãn `"Quá hạn"` hiển thị. Đổi trạng thái sang `Đã hủy`, nhập `"ab"` và bấm `Lưu thay đổi` → verify lỗi `#task-cancel-reason-error`. Nhập `"Khách hàng thay đổi phạm vi triển khai"` và lưu. | UI chặn `"ab"`, lưu thành công với lý do hợp lệ; ẩn nhãn `"Quá hạn"`, hiện banner hủy; DB lưu `status="CANCELLED"`, `cancelReason`, `cancelledAt != null`, `completedAt = null`; `Activity` ghi `STATUS_CHANGED`. | UI báo lỗi `"tối thiểu 3 ký tự"`, sau đó lưu `200 OK`, ẩn nhãn `"Quá hạn"`, hiện banner hủy; DB & bảng `Activity` khớp 100%. | ✅ **PASS** |
| **TC-03** | US-02 (S1, S2, S4) | Mở `/board?projects=[pid]` ở chế độ mặc định. Click vùng trống và nhấn phím tắt `Alt+H`. Tắt lại `Alt+H` và bật bộ lọc `Quá hạn`. | Mặc định ẩn `T1` (`CANCELLED`); `Alt+H` mở bảng `Danh sách công việc đã hủy` hiển thị `T1`; lọc `Quá hạn` không liệt kê `T1`. | Mặc định `count(T1) = 0`; `Alt+H` hiển thị bảng có `T1`; bộ lọc `Quá hạn` loại trừ `T1`. | ✅ **PASS** |
| **TC-04** | US-01 (S2, S6), EC-01, EC-02, EC-03 | Chuyển `T2` từ `DONE` → `CANCELLED`; sửa `title` khi đang ở `CANCELLED` (không gửi `cancelReason`); gửi `cancelReason: ""` khi đang ở `CANCELLED`; khôi phục `CANCELLED` → `DONE`. | `DONE → CANCELLED` xóa `completedAt = null`; EC-02 giữ nguyên `cancelReason` cũ và chặn `""` (`400`); khôi phục `→ DONE` xóa `cancelledAt = null`, `cancelReason = null`, đặt `completedAt != null`. | Toàn bộ chuyển đổi và kiểm tra DB cho `T2` khớp 100% đặc tả. | ✅ **PASS** |
| **TC-05** | US-03 (S1..S6), US-05 (S1) | Dự án test có 5 task (1 `CANCELLED` 5đ quá hạn + `URGENT`, 2 `DONE` 11đ, 2 `TODO` 4đ). Kiểm tra `/api/projects/[pid]/dashboard`, `/api/projects/[pid]/reports`, `/api/my-work`, `/my-work`, `/api/me/stats?scope=me`, `/projects/[pid]/sprints` và dự án `QAZERO` (100% `CANCELLED`). | Dashboard: `totalTasks=4`, `completionRate=50`, `overdueTasks=0`, `urgentTasks=0`, `activeSprint.totalPoints=15`; Reports: `total=4`, `totalPoints=15`, `overdue=0`; MyWork ẩn `T1` mặc định; Me/Stats `total=4, open=2`; Zero-project `totalTasks=0, completionRate=0` (không `NaN`). | Tất cả 5 endpoint + UI MyWork/Sprints + Zero-division trả số liệu chính xác tuyệt đối. | ✅ **PASS** |
| **TC-06** | US-04 (S1..S8), EC-04, EC-05, EC-06 | `T3` (`startedAt=null`) → `IN_PROGRESS` (auto-fill `T1`) → `TODO` → `IN_PROGRESS` (EC-05 giữ `T1`). Mở `TaskDialog` của `T3` bấm nút `X` xóa `startedAt` và Lưu (EC-04). `T4` (`startedAt` cố định `2026-11-25T09:00:00Z`) → `IN_PROGRESS` (không ghi đè). Nhập `startedAt > dueDate` trên `TaskDialog` (EC-06). Gọi `POST` tạo task `TODO`/`IN_PROGRESS` và `PATCH` với `"invalid-date"`. | Auto-fill `T1`, EC-05 giữ `T1`, EC-04 lưu `null` không auto-fill lại, `T4` giữ nguyên `2026-11-25T09:00:00Z`, EC-06 hiện cảnh báo vàng nhưng vẫn cho lưu `200`, `POST` & `400 invalid-date` đúng. | Toàn bộ luồng `startedAt` trên UI, API và PostgreSQL đều khớp 100%. | ✅ **PASS** |
| **TC-07** | US-01 (S7), US-04 (S8), EC-08 | Dùng tài khoản `VIEWER` (`test_viewer_*@test.internal`) gọi `PATCH` hủy, khôi phục, sửa `startedAt` và mở `TaskDialog` trên `/board`. | API trả `403 Forbidden`; UI hiển thị badge `"Chế độ chỉ xem"`, vô hiệu hóa `Lưu thay đổi`, dropdown trạng thái (`data-p-disabled="true"`) và input `startedAt`. | Cả 3 API call trả `403`; UI khóa toàn bộ control chỉnh sửa đúng quy chuẩn. | ✅ **PASS** |
| **TC-08** | US-05 (S2), Regression | Tạo task `BACKLOG`, chuyển sang `TODO` kèm sửa tiêu đề, xóa task; kiểm tra toàn bộ console/page errors xuyên suốt phiên browser. | CRUD bình thường trả `201`/`200`/`200`; `consoleErrors.length === 0`. | Pass hoàn toàn với 0 console errors và 0 page errors. | ✅ **PASS** |

---

## 3. Ghi nhận Vấn đề & Verification Gate

- **Bug P0/P1 mở:** Không có (`0`).
- **Ghi chú theo dõi từ Bước 3.1 (`UX-001`):** `MyWorkView` truyền `canEdit = true` ở UI nhưng API backend đã chặn `VIEWER` với HTTP `403` (đã xác nhận an toàn ở `TC-07`). Đề xuất cải tiến minor này không chặn release.

```text
Verification run: 2026-12-01 12:03 — http://localhost:3000 (Next.js 16.3.1 + PostgreSQL 17)
Test case cuối đã chạy: TC-08 Regression + Unit tests (tests/unit/task-lifecycle.test.ts)
Kết quả: Pass — E2E 8/8 PASS, Unit 10/10 PASS, Cleanup DB COUNT=0, 0 console/page errors
```
