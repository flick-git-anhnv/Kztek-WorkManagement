# AC-task-lifecycle-updates: Đặc tả User Stories, Acceptance Criteria & Công thức KPI

> **Phiên bản:** 1.0 | **Ngày lập:** 2026-12-01 | **Người lập:** Business Analyst (L4)  
> **Tài liệu nguồn:** [PRD-task-lifecycle-updates.md](../prd/PRD-task-lifecycle-updates.md) (v1.0)  
> **Plan liên quan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` | **Độ ưu tiên:** P1

---

## 1. Mục tiêu & Phạm vi tài liệu

Tài liệu này chi tiết hóa toàn bộ yêu cầu từ PRD thành các **User Stories**, **Acceptance Criteria (Given/When/Then)**, **Sơ đồ luồng nghiệp vụ**, **Ma trận công thức Overdue & KPI**, và **Quyết định chốt các điểm mở** để làm đầu vào trực tiếp cho UI/UX Designer (Bước 1.3), Tech Lead (Bước 1.6), Senior Developer (Bước 2.1) và QA Engineer (Bước 3.2).

---

## 2. Chốt các điểm mở từ PRD (Business Decisions)

| Mã | Vấn đề mở từ PRD | Quyết định chốt của BA | Lưu ý cho bước sau |
|---|---|---|---|
| **BD-01** | Nhãn & màu hiển thị của trạng thái `CANCELLED` | Chuẩn hóa `id: "CANCELLED"`, nhãn tiếng Việt: **`Đã hủy`**, màu: **`#64748b`** (Slate, đồng bộ 100% với `PROJECT_STATUSES.CANCELLED` trong `src/lib/constants.ts`). | **UX (1.3) & TL (1.6):** Dùng đúng nhãn `Đã hủy` xuyên suốt dropdown, badge, filter, bảng thống kê và Activity log. |
| **BD-02** | Ngưỡng độ dài bắt buộc của `cancelReason` | - Bắt buộc khác rỗng sau khi `.trim()`.<br>- Độ dài tối thiểu: **≥ 3 ký tự** (sau `.trim()`) để tránh nhập ký tự vô nghĩa như `"."` hoặc `"a"`.<br>- Độ dài tối đa: **≤ 1000 ký tự**.<br>- Nếu rỗng, chỉ chứa khoảng trắng, `< 3` ký tự hoặc `> 1000` ký tự: UI chặn lưu & báo lỗi; API trả HTTP `400 Bad Request` kèm thông báo tiếng Việt cụ thể. | **TL (1.6):** Cấu hình Zod validation ở cả hai endpoint `PATCH /api/tasks/[taskId]` và `PATCH /api/projects/[projectId]/tasks/[taskId]` (và `POST` nếu tạo ở `CANCELLED`). |
| **BD-03** | Định dạng nhập liệu `startDate` / `startedAt` trên UI (PRD R2) | - **Lưu trữ DB/API:** Kiểu `DateTime` (ISO 8601 UTC timestamp), tương đồng `completedAt` và `dueDate`. API chấp nhận cả ISO datetime đầy đủ (`YYYY-MM-DDTHH:mm:ss.sssZ` / `YYYY-MM-DDTHH:mm`) và chuỗi ngày (`YYYY-MM-DD`) hoặc `null`.<br>- **Control trên UI (`TaskDialog`, `NewTaskDialog`):** Dùng `<Input type="datetime-local" />` để giữ nguyên và cho phép chỉnh sửa chính xác cả **Ngày + Giờ** do cơ chế `auto-fill` sinh ra, kèm nút xóa nhanh để đưa về `null`. | **UX (1.3):** Thiết kế layout cụm thời gian (`Ngày bắt đầu thực hiện` & `Hạn chót hoàn thành`) cân đối, thân thiện; hiển thị giờ theo múi giờ local trình duyệt. **TL (1.6):** Chốt tên cột Prisma (`startedAt` hoặc `startDate`) và xử lý timezone chuẩn khi parse từ `datetime-local`. |
| **BD-04** | Quick-Toggle trên `/my-work` & Kéo thả Kanban `/board` (PRD R3) | - Trên `/my-work`: **Ẩn hoặc vô hiệu hóa** nút quick-toggle hoàn thành nhanh đối với task có `status === "CANCELLED"`.<br>- Khi quick-toggle từ trạng thái mở sang `DONE` hoặc từ `DONE` về `IN_PROGRESS`: gọi `PATCH` và đồng bộ state từ response (nếu `DONE` → `IN_PROGRESS` mà `startDate`/`startedAt` đang `null` thì backend auto-fill `now()`).<br>- Trên `/board`: Kéo thả sang cột `IN_PROGRESS` phải nhận lại object `task` từ response API để cập nhật `startDate`/`startedAt` vào state/SWR cache ngay lập tức. | **SD (2.1):** Tránh optimistic update tự bịa giá trị `startDate`/`startedAt` lệch với server; cập nhật bằng response sau `PATCH`. |
| **BD-05** | Tính `CANCELLED` trong Sprint Burndown & Velocity (PRD R4) | - Khi task trong Sprint bị chuyển sang `CANCELLED`: Tổng điểm hiệu lực (`totalPoints`) và tổng task hiệu lực của Sprint **giảm tương ứng** (loại trừ `CANCELLED`) ở cả Active Sprint Summary, Sprint Detail, Burndown (`totalPoints`) và Velocity (`committed` hoặc tách rõ số liệu thực tế không tính task hủy). | **TL (1.6):** Áp dụng bộ lọc `status !== "CANCELLED"` nhất quán ở `/api/projects/[projectId]/reports` và `src/app/projects/[projectId]/sprints/page.tsx`. |

---

## 3. Sơ đồ luồng nghiệp vụ (Business Flows)

### 3.1. Luồng chuyển trạng thái "Đã hủy" (`CANCELLED`) & Khôi phục

![Hình 1: Luồng chuyển trạng thái Đã hủy và khôi phục công việc](images/AC-task-lifecycle-updates_mmd01_d798f052.png)

*Giải thích luồng:* Khi chọn trạng thái `Đã hủy`, hệ thống kiểm tra quyền (`VIEWER` bị chặn 403) và bắt buộc `cancelReason` dài 3–1000 ký tự sau `.trim()`. Nếu hợp lệ, task được gắn `cancelledAt`, xóa `completedAt`, ẩn khỏi Kanban mặc định và loại khỏi Overdue/KPI; người dùng vẫn có thể bật bộ lọc `Đã hủy` để xem lại hoặc khôi phục (khi khôi phục, `cancelledAt`/`cancelReason` trên Task được xóa sạch nhưng lịch sử hủy vẫn lưu trong `Activity`).

### 3.2. Luồng quản lý Ngày bắt đầu thực hiện (`startDate` / `startedAt`)

![Hình 2: Luồng xác định và bảo vệ giá trị Ngày bắt đầu thực hiện](images/AC-task-lifecycle-updates_mmd02_32175592.png)

*Giải thích luồng:* Giá trị nhập/sửa thủ công của người dùng luôn được ưu tiên cao nhất; thao tác chủ động xóa trống khi task đang ở `IN_PROGRESS` sẽ lưu `null` mà không tự động điền lại. Khi chuyển từ trạng thái khác sang `IN_PROGRESS` mà không nhập tay, hệ thống chỉ tự điền `now()` nếu DB đang `null` và tuyệt đối không ghi đè giá trị đã có.

---

## 4. Chi tiết User Stories & Acceptance Criteria

### US-01: Chuyển công việc sang trạng thái "Đã hủy" (`CANCELLED`) kèm lý do bắt buộc

> **Là** Thành viên dự án (Member / Team Leader / Project Owner / Admin),  
> **Tôi muốn** chuyển một công việc sang trạng thái **Đã hủy (`CANCELLED`)** và bắt buộc nhập **Lý do hủy**,  
> **Để** dừng các công việc không còn triển khai mà vẫn bảo toàn đầy đủ bình luận, tệp đính kèm và vết kiểm toán lý do dừng việc.

#### Acceptance Criteria

- **Scenario 1 (Happy path — Hủy task từ Task Detail Dialog):**
  - **Given** người dùng có quyền chỉnh sửa task (`canEditTask === true`) đang mở `TaskDialog` của một task ở trạng thái `TODO` (hoặc `BACKLOG`, `IN_PROGRESS`, `IN_REVIEW`).
  - **When** người dùng chọn trạng thái `Đã hủy (CANCELLED)` trong dropdown trạng thái, nhập lý do hủy `"Khách hàng thay đổi phạm vi triển khai"` (≥ 3 ký tự) và bấm **Lưu**.
  - **Then** hệ thống gửi `PATCH` thành công (`200 OK`), cập nhật `status = "CANCELLED"`, `cancelReason = "Khách hàng thay đổi phạm vi triển khai"`, `cancelledAt = <thời điểm hiện tại>`, `completedAt = null`, ghi 1 bản ghi `Activity` với `action = "STATUS_CHANGED"` có chứa tên trạng thái `Đã hủy` và nội dung lý do hủy, phát sự kiện realtime SSE và cập nhật ngay giao diện.

- **Scenario 2 (Happy path — Hủy task đang ở trạng thái `DONE`):**
  - **Given** một task đang ở trạng thái `DONE` và có `completedAt` khác `null`.
  - **When** người dùng chuyển task sang `CANCELLED` với lý do hủy hợp lệ.
  - **Then** hệ thống cập nhật `status = "CANCELLED"`, `cancelledAt = now()`, đồng thời xóa `completedAt = null` để task không bị tính nhầm là đã hoàn thành trong các báo cáo.

- **Scenario 3 (Negative — Thiếu lý do hủy hoặc chỉ nhập khoảng trắng trên UI):**
  - **Given** người dùng đang chọn trạng thái đích là `Đã hủy (CANCELLED)` trong `TaskDialog`.
  - **When** ô Lý do hủy để trống hoặc chỉ chứa khoảng trắng (`"   "`) hoặc ít hơn 3 ký tự sau khi `.trim()` (VD: `"ab"`) và người dùng bấm **Lưu** (hoặc nhấn `Ctrl+S`).
  - **Then** UI không gửi request lưu (hoặc chặn submit), giữ nguyên modal mở, hiển thị thông báo lỗi rõ ràng tiếng Việt ngay tại ô Lý do hủy (VD: `"Vui lòng nhập lý do hủy tối thiểu 3 ký tự"`).

- **Scenario 4 (Negative — Vượt quá 1000 ký tự cho lý do hủy):**
  - **Given** người dùng nhập chuỗi lý do hủy dài > 1000 ký tự sau `.trim()`.
  - **When** người dùng bấm **Lưu** trên UI hoặc gọi API `PATCH`.
  - **Then** UI báo lỗi vượt giới hạn 1000 ký tự; API trả về `400 Bad Request` kèm thông báo lỗi tiếng Việt.

- **Scenario 5 (Negative — Gọi API `PATCH` chuyển sang `CANCELLED` thiếu/sai `cancelReason`):**
  - **Given** client gọi trực tiếp `PATCH /api/tasks/[taskId]` hoặc `PATCH /api/projects/[projectId]/tasks/[taskId]` với `{ "status": "CANCELLED" }` mà không có `cancelReason`, hoặc `cancelReason: "  "`, hoặc `cancelReason: "ok"`.
  - **When** backend xử lý request.
  - **Then** API từ chối cập nhật và trả về HTTP `400 Bad Request` với JSON `{ "error": "..." }` tiếng Việt; dữ liệu task trong DB không bị thay đổi.

- **Scenario 6 (Edge Case EC2 — Cập nhật trường khác khi task ĐANG ở `CANCELLED`):**
  - **Given** một task trong DB đang ở `status = "CANCELLED"` với `cancelReason = "Trùng với task #12"`.
  - **When** người dùng sửa trường khác (VD: thêm comment, sửa `description` hoặc sửa nội dung `cancelReason` mới hợp lệ) mà payload `PATCH` giữ nguyên `status = "CANCELLED"` (hoặc không truyền `status`) và không truyền `cancelReason` rỗng.
  - **Then** hệ thống cho phép lưu và giữ nguyên `cancelReason` hiện có (hoặc cập nhật `cancelReason` mới nếu hợp lệ), không reset `cancelledAt`. Ngược lại, nếu payload gửi `cancelReason: ""` hoặc `null` khi trạng thái đích vẫn là `CANCELLED`, API trả về `400 Bad Request`.

- **Scenario 7 (Negative — Phân quyền `VIEWER`):**
  - **Given** tài khoản có vai trò `VIEWER` trong dự án.
  - **When** mở `TaskDialog` của một task (kể cả task đang `CANCELLED` hay trạng thái khác) hoặc gọi API `PATCH` đổi sang `CANCELLED`.
  - **Then** UI vô hiệu hóa dropdown trạng thái và nút Lưu (chỉ cho phép đọc lý do hủy & thời gian hủy nếu task đã hủy); API trả về `403 Forbidden`.

---

### US-02: Ẩn mặc định task "Đã hủy" trên Kanban Board, lọc xem lại & khôi phục

> **Là** Thành viên dự án,  
> **Tôi muốn** Kanban Board mặc định ẩn toàn bộ công việc `Đã hủy` nhưng có bộ lọc để xem lại và khôi phục khi cần,  
> **Để** bảng làm việc tập trung vào các đầu việc đang triển khai mà không mất khả năng tra cứu hay mở lại công việc.

#### Acceptance Criteria

- **Scenario 1 (Happy path — Kanban Board mặc định ẩn `CANCELLED`):**
  - **Given** dự án có các task thuộc đủ 6 trạng thái (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `CANCELLED`).
  - **When** người dùng mở `/board` ở trạng thái bộ lọc mặc định (chưa bật xem việc đã hủy).
  - **Then** bảng Kanban chỉ hiển thị 5 cột làm việc chính (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`), và toàn bộ task có `status === "CANCELLED"` **không hiển thị** trên bất kỳ cột nào; không có vùng kéo thả để hủy trực tiếp trên board.

- **Scenario 2 (Happy path — Bật bộ lọc để xem lại các công việc `CANCELLED`):**
  - **Given** người dùng đang ở màn hình `/board`.
  - **When** người dùng chọn trạng thái `Đã hủy` trong bộ lọc trạng thái (hoặc bật tùy chọn hiển thị công việc đã hủy theo thiết kế UX Bước 1.3).
  - **Then** danh sách các task `CANCELLED` thuộc dự án/bộ lọc hiện tại được hiển thị rõ ràng với badge trạng thái `Đã hủy` màu Slate (`#64748b`), cho phép click để mở `TaskDialog` xem chi tiết `cancelReason` và `cancelledAt`.

- **Scenario 3 (Happy path — Khôi phục task từ `CANCELLED` sang trạng thái làm việc khác):**
  - **Given** người dùng có quyền sửa task đang mở `TaskDialog` của một task ở trạng thái `CANCELLED` (trước đó có `cancelReason` và `cancelledAt`).
  - **When** người dùng đổi trạng thái về `TODO` (hoặc `BACKLOG`, `IN_REVIEW`, `IN_PROGRESS`, `DONE`) và bấm **Lưu**.
  - **Then** hệ thống đặt `cancelledAt = null`, `cancelReason = null` trên bảng `Task`, giữ nguyên bản ghi `Activity` của lần hủy trước đó, ghi thêm 1 bản ghi `Activity` mới (`chuyển trạng thái từ Đã hủy sang [Trạng thái mới]`), task lập tức xuất hiện trở lại trên Kanban Board và được tính lại vào KPI/Overdue.
  - **And** nếu khôi phục thẳng sang `DONE`, hệ thống đặt `completedAt = now()`.
  - **And** nếu khôi phục thẳng sang `IN_PROGRESS`, hệ thống áp dụng đúng rule auto-fill `startDate`/`startedAt` (điền `now()` nếu đang `null`, giữ nguyên nếu đã từng có).

- **Scenario 4 (Edge Case — Bộ lọc `Quá hạn (OVERDUE)` trên Board):**
  - **Given** trong dữ liệu Board có task `CANCELLED` với `dueDate < hôm nay`.
  - **When** người dùng chọn bộ lọc thời gian `Quá hạn` (`timeFilter === "OVERDUE"`) trên `/board` (kể cả khi đang bật xem việc đã hủy).
  - **Then** task `CANCELLED` **không** được liệt kê trong kết quả lọc `Quá hạn`.

---

### US-03: Loại trừ công việc "Đã hủy" khỏi Overdue, Urgent & Chỉ số KPI trên toàn hệ thống

> **Là** Quản lý dự án / Trưởng nhóm / Thành viên,  
> **Tôi muốn** mọi công việc ở trạng thái `Đã hủy (CANCELLED)` được loại trừ hoàn toàn khỏi danh sách Quá hạn (Overdue), Việc khẩn cấp (Urgent) và mẫu số tính KPI hoàn thành,  
> **Để** số liệu hiệu suất cá nhân, dự án và Sprint phản ánh trung thực khối lượng công việc thực tế.

#### Acceptance Criteria

- **Scenario 1 (Dashboard dự án — `/projects/[projectId]/dashboard`):**
  - **Given** dự án có 10 task: 4 `DONE`, 4 đang mở (`TODO`/`IN_PROGRESS`, trong đó 1 task trễ hạn và 1 task `URGENT`), và 2 `CANCELLED` (trong đó cả 2 đều có `dueDate < today` và 1 task có `priority = "URGENT"`).
  - **When** người dùng mở Dashboard dự án (gọi `/api/projects/[projectId]/dashboard`).
  - **Then** hệ thống tính toán:
    - `Tổng công việc hiệu lực` = `10 - 2 = 8` (2 task `CANCELLED` bị loại khỏi mẫu số).
    - `completionRate` = `Math.round((4 / 8) * 100) = 50%` (không phải `40%`).
    - `overdueTasks` = `1` (2 task `CANCELLED` trễ hạn không bị tính).
    - `urgentTasks` = `1` (task `CANCELLED` có độ ưu tiên `URGENT` không bị tính).
    - Danh sách `urgentAndOverdueTasks` không chứa bất kỳ task `CANCELLED` nào.
    - `memberWorkloads` và `activeSprint` đều loại trừ `CANCELLED` khỏi tổng task, tổng Story Points và mẫu số `completionRate`.

- **Scenario 2 (Báo cáo dự án — `/projects/[projectId]/reports`):**
  - **Given** dự án có các task `CANCELLED` (có `dueDate` quá khứ và có gắn `storyPoints` trong Active Sprint).
  - **When** người dùng xem trang Reports (gọi `/api/projects/[projectId]/reports`).
  - **Then** `summary.overdue`, `accountReports[].overdueCount`, `accountReports[].completionRate`, `accountReports[].pointsRate`, `burndown` (`totalPoints` của Active Sprint) và `velocity` (`committed` points) đều loại trừ task `CANCELLED`.

- **Scenario 3 (Việc của tôi — `/my-work`):**
  - **Given** người dùng được giao 1 task `CANCELLED` có `dueDate` là hôm qua hoặc hôm nay.
  - **When** người dùng mở `/my-work` (gọi `/api/my-work`).
  - **Then**
    - Task `CANCELLED` không được cộng vào `stats.overdue`, `stats.dueToday`, hay `stats.todo`.
    - Mặc định danh sách Việc của tôi ẩn (hoặc tách khỏi danh sách mặc định) các task `CANCELLED`; khi người dùng chọn lọc trạng thái `Đã hủy` mới hiển thị để xem lại.
    - Nút quick-toggle (tick hoàn thành nhanh) bị ẩn hoặc vô hiệu hóa trên các dòng task `CANCELLED`.

- **Scenario 4 (Thống kê cá nhân/nhóm — `/api/me/stats` & `/my-stats`):**
  - **Given** người dùng có các task `CANCELLED` trong kỳ thống kê.
  - **When** xem thống kê `scope=me|team|all` (`/api/me/stats`).
  - **Then** task `CANCELLED` không xuất hiện trong `open`, `overdue`, `upcoming`, `projectDist[].open`, `projectDist[].total`, `memberDist[].open`, `memberDist[].overdue`.

- **Scenario 5 (Trang Sprints — `/projects/[projectId]/sprints`):**
  - **Given** một Sprint có 5 task (tổng 20 điểm), trong đó 1 task (5 điểm) bị chuyển sang `CANCELLED` và 2 task (10 điểm) đã `DONE`.
  - **When** xem thống kê tiến độ Sprint trên trang `/sprints` và `SprintDetailDialog`.
  - **Then** tổng điểm hiệu lực của Sprint là `15` điểm (không tính 5 điểm của task `CANCELLED`), tiến độ hoàn thành tính trên mẫu số hiệu lực `10 / 15 = 67%` (và task `CANCELLED` được hiển thị tách biệt hoặc gắn nhãn `Đã hủy` rõ ràng nếu có trong danh sách chi tiết Sprint).

- **Scenario 6 (Edge Case — Tất cả task trong dự án/Sprint đều `CANCELLED`):**
  - **Given** toàn bộ task đều ở trạng thái `CANCELLED` (`Tổng hiệu lực = 0`).
  - **When** hệ thống tính `completionRate`, `pointsCompletionRate`, `onTimeRate`.
  - **Then** không xảy ra lỗi chia cho 0 (`NaN` / `Infinity`); các tỷ lệ hoàn thành trả về `0` (hoặc `null` đối với `onTimeRate` theo quy ước hiện hành).

- **Scenario 7 (UI `TaskDialog` — Badge "Quá hạn" trong chi tiết task):**
  - **Given** một task đang ở trạng thái `CANCELLED` có `dueDate` là ngày trong quá khứ.
  - **When** người dùng mở `TaskDialog` của task đó.
  - **Then** nhãn cảnh báo `"Quá hạn"` cạnh ô `Hạn chót hoàn thành` **không** được hiển thị.

---

### US-04: Nhập, chỉnh sửa thủ công và tự động điền Ngày bắt đầu thực hiện (`startDate` / `startedAt`)

> **Là** Thành viên dự án,  
> **Tôi muốn** nhập/chỉnh sửa/xóa thủ công **Ngày bắt đầu thực hiện** trong chi tiết công việc (hoặc khi tạo mới) và để hệ thống tự động ghi nhận khi công việc bắt đầu chuyển sang `Đang thực hiện (IN_PROGRESS)` nếu trường này chưa có giá trị,  
> **Để** theo dõi chính xác thời điểm bắt đầu triển khai thực tế mà không mất dữ liệu đã lập lịch hoặc đã ghi nhận trước đó.

#### Acceptance Criteria

- **Scenario 1 (Happy path — Tự động điền khi chuyển sang `IN_PROGRESS` lần đầu):**
  - **Given** một task đang ở trạng thái `TODO` (hoặc `BACKLOG`, `IN_REVIEW`, `DONE`, `CANCELLED`) và có `startDate/startedAt === null`.
  - **When** người dùng chuyển trạng thái task sang `IN_PROGRESS` (qua `TaskDialog`, kéo thả trên `/board`, hoặc quick-toggle trên `/my-work`) mà không nhập giá trị ngày bắt đầu mới.
  - **Then** backend tự động gán `startDate/startedAt = now()` khi lưu vào DB, trả về giá trị mới trong response và UI hiển thị ngay mốc thời gian này trong `TaskDialog`.

- **Scenario 2 (Happy path — KHÔNG ghi đè khi `startDate`/`startedAt` đã có giá trị):**
  - **Given** một task đang ở trạng thái `TODO` và đã có sẵn `startDate/startedAt = "2026-11-25T09:00:00.000Z"` (do người dùng nhập tay trước đó hoặc đã auto-fill từ lần làm trước).
  - **When** người dùng chuyển trạng thái sang `IN_PROGRESS` (qua `TaskDialog` hoặc kéo thả Kanban) mà không sửa trường ngày bắt đầu.
  - **Then** hệ thống **TUYỆT ĐỐI giữ nguyên** giá trị `"2026-11-25T09:00:00.000Z"`, **không** ghi đè thành `now()`.

- **Scenario 3 (Happy path — Nhập tay đồng thời với chuyển sang `IN_PROGRESS`):**
  - **Given** một task đang ở `TODO` và có `startDate/startedAt = null` (hoặc giá trị cũ `T0`).
  - **When** người dùng mở `TaskDialog`, chọn ngày bắt đầu mới là `T_custom` (`"2026-11-28T08:30"`), đồng thời đổi trạng thái sang `IN_PROGRESS` và bấm **Lưu**.
  - **Then** hệ thống ưu tiên lưu chính xác giá trị `T_custom` do người dùng nhập, không ghi đè thành `now()`.

- **Scenario 4 (Edge Case EC5 — Chuyển trạng thái qua lại `TODO` → `IN_PROGRESS` → `TODO` → `IN_PROGRESS`):**
  - **Given** task bắt đầu ở `TODO` với `startDate/startedAt = null`.
  - **When** lần 1 chuyển `TODO` → `IN_PROGRESS` (hệ thống auto-fill `T1`), sau đó chuyển lùi về `TODO`, rồi lần 2 chuyển lại `TODO` → `IN_PROGRESS`.
  - **Then** khi chuyển về `TODO`, hệ thống giữ nguyên `T1` (không tự xóa); khi chuyển lại `IN_PROGRESS` lần 2, hệ thống tiếp tục giữ nguyên `T1` (không ghi đè thành `T2`).

- **Scenario 5 (Edge Case EC4 — Chủ động xóa trống `startDate`/`startedAt` khi task đang ở `IN_PROGRESS`):**
  - **Given** task **đã đang** ở trạng thái `IN_PROGRESS` (`task.status === "IN_PROGRESS"`) và có giá trị `startDate/startedAt = T1`.
  - **When** người dùng mở `TaskDialog`, xóa trống trường Ngày bắt đầu thực hiện (đưa về `null`) và bấm **Lưu** (trạng thái vẫn giữ `IN_PROGRESS`).
  - **Then** hệ thống tôn trọng thao tác xóa, lưu `startDate/startedAt = null` vào DB và **không** tự động điền lại `now()` trong lần lưu này.

- **Scenario 6 (Happy path — Tạo task mới trong `NewTaskDialog` hoặc `POST /api/projects/[projectId]/tasks`):**
  - **Given** người dùng mở `NewTaskDialog` (hoặc gọi `POST` API).
  - **When**:
    - Trường hợp A: Chọn trạng thái `TODO` và bỏ trống Ngày bắt đầu → lưu với `startDate/startedAt = null`.
    - Trường hợp B: Chọn trạng thái `IN_PROGRESS` và bỏ trống Ngày bắt đầu → backend tự động điền `startDate/startedAt = now()`.
    - Trường hợp C: Nhập cụ thể Ngày bắt đầu `T_custom` (ở bất kỳ trạng thái nào) → backend lưu đúng `T_custom`.
  - **Then** dữ liệu được lưu chính xác theo 3 trường hợp trên và hiển thị lại đúng trong `TaskDialog`.

- **Scenario 7 (Edge Case EC6 — Ngày bắt đầu lớn hơn Hạn chót `startDate > dueDate`):**
  - **Given** task có `dueDate = "2026-11-20"` và người dùng nhập `startDate/startedAt = "2026-11-25T10:00"`.
  - **When** người dùng nhập giá trị và bấm **Lưu**.
  - **Then** hệ thống **không** chặn lưu (cho phép lưu bình thường vì thực tế có task bắt đầu trễ), nhưng UI hiển thị cảnh báo trực quan nhẹ (VD: icon/chú thích màu vàng `"Ngày bắt đầu sau hạn chót"`).

- **Scenario 8 (Negative — Phân quyền `VIEWER` & Dữ liệu ngày không hợp lệ):**
  - **Given** tài khoản `VIEWER` hoặc client gửi chuỗi ngày không hợp lệ (VD: `"invalid-date"`) lên API.
  - **When** thực hiện thao tác chỉnh sửa `startDate`/`startedAt`.
  - **Then** với `VIEWER`, UI vô hiệu hóa control và API trả `403 Forbidden`; với chuỗi ngày sai định dạng, API trả `400 Bad Request`.

---

### US-05: Tương thích dữ liệu cũ, Realtime SSE & Đồng bộ Cache SWR

> **Là** Người dùng hệ thống,  
> **Tôi muốn** các công việc cũ trước đợt nâng cấp hoạt động ổn định và số liệu giữa các màn hình luôn đồng bộ ngay sau khi hủy/khôi phục hoặc cập nhật ngày bắt đầu,  
> **Để** không gặp lỗi hiển thị hoặc sai lệch số liệu khi chuyển tab.

#### Acceptance Criteria

- **Scenario 1 (Edge Case EC7 — Tương thích dữ liệu cũ có giá trị `null`):**
  - **Given** các task đã tồn tại trong DB PostgreSQL trước migration có `startDate/startedAt = NULL`, `cancelReason = NULL`, `cancelledAt = NULL`.
  - **When** người dùng mở Board, MyWork, Dashboard, Reports, Sprints và `TaskDialog`.
  - **Then** hệ thống không phát sinh lỗi runtime/null-pointer; trường Ngày bắt đầu hiển thị trạng thái trống (`Chưa đặt` / placeholder); hệ thống **không** tự động backfill `startDate = createdAt`.

- **Scenario 2 (Edge Case EC9 — Invalidate Cache & Realtime SSE):**
  - **Given** người dùng vừa thực hiện hủy task, khôi phục task, hoặc cập nhật `startDate`/`startedAt` trong `TaskDialog` (hoặc kéo thả trên `/board`).
  - **When** API `PATCH` trả về thành công.
  - **Then** client cập nhật/invalidate các khóa SWR cache liên quan (`/api/board`, `/api/projects/[projectId]/tasks`, `/api/my-work`, `/api/projects/[projectId]/dashboard`, `/api/projects/[projectId]/reports`, `/api/me/stats`) và server phát sự kiện `TASK_CHANGED` qua SSE bus để các tab/người dùng khác nhận đồng bộ ngay.

---

## 5. Ma trận công thức tính Overdue, Urgent & KPI toàn hệ thống

> **Quy ước tập hợp công việc:**
> - `OPEN_STATUSES` = `["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW"]`
> - `TERMINAL_STATUSES` = `["DONE", "CANCELLED"]`
> - `Tổng công việc hiệu lực (Effective Total Tasks)` = Số task có `status ≠ "CANCELLED"` (tức `status IN ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]`).
> - `Tổng Story Points hiệu lực (Effective Total Points)` = Tổng `storyPoints ?? 0` của các task có `status ≠ "CANCELLED"`.

| Màn hình / Endpoint | Chỉ số | Công thức / Điều kiện hiện tại (cũ) | Công thức chuẩn bắt buộc (mới) | Ghi chú xử lý `CANCELLED` |
|---|---|---|---|---|
| **Project Dashboard**<br>`/api/projects/[projectId]/dashboard` | `summary.totalTasks` & `totalStoryPoints` | Đếm tất cả task trong project | Đếm các task có `status ≠ "CANCELLED"` | Không cộng task `CANCELLED` vào tổng hiệu lực |
| **Project Dashboard** | `summary.cancelledTasks` *(tùy chọn bổ sung)* & `statusDistribution` | Chưa có `CANCELLED` | Đếm riêng task `status === "CANCELLED"` trong `statusDistribution` (và trường riêng nếu cần) | Chỉ để tham khảo số lượng đã hủy, không tính vào mẫu số KPI |
| **Project Dashboard** | `summary.completionRate` & `pointsCompletionRate` | `doneTasks / totalTasks × 100` | `doneTasks / EffectiveTotalTasks × 100` (0 nếu mẫu số = 0) | Loại trừ `CANCELLED` khỏi mẫu số |
| **Project Dashboard** | `summary.remainingStoryPoints` | `totalStoryPoints - doneStoryPoints` | `EffectiveTotalPoints - doneStoryPoints` | Không tính điểm của task `CANCELLED` là điểm còn lại |
| **Project Dashboard** | `overdueTasks`, `urgentTasks`, `overdueGroupByAssignee`, `urgentAndOverdueList` | `status: { not: "DONE" }` | `status: { notIn: ["DONE", "CANCELLED"] }` | `CANCELLED` không bao giờ là Overdue hay Urgent |
| **Project Dashboard** | `activeSprint` (`totalTasks`, `totalPoints`) & `memberWorkloads` (`totalTasks`, `storyPoints`, `completionRate`) | Đếm tất cả status | Chỉ tính các task `status ≠ "CANCELLED"` | Sprint & Workload không bị nhiễu bởi task hủy |
| **Project Reports**<br>`/api/projects/[projectId]/reports` | `burndown` (`totalPoints`, `remaining`) | Cộng tất cả `sprintTasks` | Chỉ cộng `sprintTasks` có `status ≠ "CANCELLED"` | Hủy task trong Active Sprint làm giảm `totalPoints` hiệu lực (chốt R4) |
| **Project Reports** | `velocity` (`committed`) | Cộng tất cả `sprintTasks` | Chỉ cộng `sprintTasks` có `status ≠ "CANCELLED"` | Giữ nhất quán với Sprint hiệu lực |
| **Project Reports** | `accountReports[].overdueTasks` & `summary.overdue` | `t.status === "DONE"` hoặc `!t.dueDate` → false | `t.status === "DONE"` hoặc `t.status === "CANCELLED"` hoặc `!t.dueDate` → false | Loại trừ `CANCELLED` khỏi Overdue |
| **Project Reports** | `accountReports[].summary` (`totalAssigned`, `totalPoints`, `remainingPoints`, `completionRate`, `pointsRate`) & `summary.total`, `summary.totalPoints` | Tính trên toàn bộ `myTasks` / `tasks` | Tính trên tập hiệu lực `status ≠ "CANCELLED"` (giữ đếm riêng `cancelled` nếu cần hiển thị) | Không làm giảm KPI cá nhân khi task bị hủy |
| **Project Reports** | `workload`, `priorityDist` | Lọc theo `openStatuses` | Giữ `openStatuses` (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`) | Đảm bảo `CANCELLED` không nằm trong `openStatuses` |
| **My Work**<br>`/api/my-work` & `my-work-view.tsx` | `stats.todo`, `stats.overdue`, `stats.dueToday` | Nhánh `else` của `t.status === "DONE"` | Bỏ qua hoàn toàn `t.status === "CANCELLED"` khi cộng `todo`, `overdue`, `dueToday`; tách `cancelledCount` riêng | Hiện tại code dùng `else` nên cần `else if (t.status === "CANCELLED") cancelledCount++` |
| **My Work** | `stats.total` & hiển thị danh sách mặc định | `tasks.length` | Mặc định ẩn `CANCELLED` khỏi danh sách việc cần làm; `stats.total` = số task hiệu lực (hoặc active) | Có filter `Đã hủy` để xem lại; vô hiệu quick-toggle trên task `CANCELLED` |
| **My Stats**<br>`/api/me/stats` | `openTasks`, `overdue`, `upcoming`, `statusDist` | Đã dùng `OPEN_STATUSES` cho `open`/`overdue`/`upcoming` | Giữ `OPEN_STATUSES`; loại `CANCELLED` khỏi `scoped` dùng cho `projectDist[].total` và sửa `projectDist[].open` từ `t.status !== "DONE"` sang `OPEN_STATUSES.includes(t.status)` | Tránh `CANCELLED` lọt vào `open` và `total` của `projectDist`; bổ sung mục `CANCELLED` trong `statusDist` nếu UI hiển thị |
| **Sprints Page & Detail**<br>`/projects/[projectId]/sprints` | `sprintStats` (`total` points, `totalCount`, % hoàn thành) | Đếm tất cả `sprintTasks` | Chỉ tính `sprintTasks.filter(t => t.status !== "CANCELLED")` trong mẫu số điểm & % | Đồng bộ với `activeSprint` trên Dashboard và `burndown` trên Reports |
| **Kanban Board Filter**<br>`src/app/board/board-view.tsx` | `timeFilter === "OVERDUE"` | `!t.dueDate` hoặc `t.status === "DONE"` | `!t.dueDate` hoặc `t.status === "DONE"` hoặc `t.status === "CANCELLED"` | Không hiện task hủy khi lọc quá hạn |
| **Task Detail Badge**<br>`src/components/board/task-dialog.tsx` | `isOverdue` | `dueDate && status !== "DONE" && ...` | `dueDate && status !== "DONE" && status !== "CANCELLED" && ...` | Không gắn nhãn "Quá hạn" cho task đã hủy |

---

## 6. Tổng hợp Edge Cases bổ sung & Kiểm tra chéo

| Mã | Tình huống | Kết quả mong đợi |
|---|---|---|
| **EC-01** | Khôi phục `CANCELLED` → `TODO` / `IN_PROGRESS` / `DONE` | `cancelledAt = null`, `cancelReason = null` trên Task; giữ vết lý do hủy cũ trong `Activity`; ghi thêm `Activity` khôi phục; hiện lại trên Kanban & KPI. |
| **EC-02** | Sửa trường khác trên task đang `CANCELLED` | Payload không gửi `cancelReason` (giữ nguyên `CANCELLED`) → giữ nguyên `cancelReason` cũ; payload gửi `cancelReason` rỗng/ngắn → HTTP `400`. |
| **EC-03** | Chuyển đổi `DONE` ↔ `CANCELLED` | `DONE → CANCELLED`: bắt buộc `cancelReason`, `cancelledAt = now()`, `completedAt = null`. `CANCELLED → DONE`: `cancelledAt = null`, `cancelReason = null`, `completedAt = now()`. |
| **EC-04** | Xóa trống `startDate` khi task đang ở `IN_PROGRESS` | Lưu `null`, **không** tự động điền lại `now()`. |
| **EC-05** | `TODO → IN_PROGRESS → TODO → IN_PROGRESS` | Giữ nguyên mốc `T1` từ lần đầu, không xóa khi lùi về `TODO`, không ghi đè thành `T2` ở lần 2. |
| **EC-06** | `startDate > dueDate` | Cho phép lưu, hiển thị cảnh báo nhẹ trên UI. |
| **EC-07** | Task cũ trước migration (`null`) | Hiển thị bình thường ("Chưa đặt"), không lỗi null-pointer, không auto-backfill `createdAt`. |
| **EC-08** | Phân quyền `VIEWER` | Bị chặn hủy, khôi phục và sửa `startDate` trên cả UI (disabled) và API (`403`). |
| **EC-09** | Multi-tab / SWR Cache & SSE | Cập nhật/invalidate cache Board, MyWork, Dashboard, Reports, Stats; phát `TASK_CHANGED` SSE. |
| **EC-10** | Hai endpoint cập nhật task song song | `PATCH /api/tasks/[taskId]` và `PATCH /api/projects/[projectId]/tasks/[taskId]` phải chia sẻ **cùng 1 hàm/rule xử lý nghiệp vụ** (không lệch logic validation `cancelReason` hay auto-fill `startDate`). |
| **EC-11** | Tạo mới task trực tiếp với `status = "CANCELLED"` qua API `POST` | Nếu `POST /api/projects/[projectId]/tasks` nhận `status = "CANCELLED"`, vẫn bắt buộc `cancelReason` hợp lệ (3..1000 ký tự), tự set `cancelledAt = now()`, nếu thiếu → `400 Bad Request`. |

---

## 7. Checklist đầu vào cho Bước 1.3 (UI/UX Designer) & Bước 1.6 (Tech Lead)

- **Bước 1.3 (UI/UX Designer):**
  - Thiết kế dropdown/badge trạng thái `Đã hủy` (`#64748b`) và form/modal nhập `Lý do hủy` bắt buộc (min 3, max 1000 ký tự, đếm ký tự/thông báo lỗi) trong `TaskDialog`.
  - Thiết kế khối hiển thị `Lý do hủy` + `Thời gian hủy` ở chế độ xem khi mở task `CANCELLED`.
  - Thiết kế bộ lọc/tùy chọn xem lại việc `Đã hủy` trên Kanban Board (`/board`) và My Work (`/my-work`) mà không tạo cột thứ 6 trên Kanban mặc định; ẩn/disable quick-toggle trên task `Đã hủy` ở `/my-work`.
  - Thiết kế control `<Input type="datetime-local" />` + nút xóa nhanh cho `Ngày bắt đầu thực hiện` trong `TaskDialog` và `NewTaskDialog`, kèm trạng thái cảnh báo nhẹ khi `startDate > dueDate`.
- **Bước 1.6 (Tech Lead):**
  - Chốt tên trường Prisma (`startedAt` vs `startDate`) và mapping `TaskDto` thống nhất.
  - Hợp nhất logic validate `CANCELLED`, `cancelReason`, `cancelledAt`, `completedAt` và auto-fill `startedAt`/`startDate` dùng chung cho cả 2 endpoint `PATCH` (`/api/tasks/[taskId]` và `/api/projects/[projectId]/tasks/[taskId]`) và `POST` (`/api/projects/[projectId]/tasks`).
  - Cập nhật đồng bộ toàn bộ 6 cụm công thức trong Ma trận mục 5.
