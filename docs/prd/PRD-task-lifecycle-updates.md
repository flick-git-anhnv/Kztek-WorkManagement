# PRD-task-lifecycle-updates: Cập nhật vòng đời công việc — Trạng thái "Hủy" & Ngày bắt đầu thực hiện

> **Phiên bản:** 1.0 | **Ngày lập:** 2026-12-01 | **Người lập:** Product Manager (L2)  
> **Plan liên quan:** `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` | **Độ ưu tiên:** P1

---

## 1. Tổng quan

### Vấn đề hiện tại
Hệ thống KZTEK Work Management hiện tại mới hỗ trợ 5 trạng thái công việc trên `Task.status` (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`) và chỉ lưu mốc thời gian `dueDate` (hạn chót), `completedAt` (thời điểm hoàn thành), `createdAt` (thời điểm tạo). Trong quá trình vận hành thực tế tại KZTEK, đội ngũ gặp hai khoảng trống lớn:
1. **Thiếu trạng thái "Hủy" (`CANCELLED`) cho công việc:** Khi một công việc bị dừng triển khai do đổi yêu cầu khách hàng, trùng lặp hoặc không còn khả thi, người thực hiện buộc phải xóa vĩnh viễn (mất lịch sử trao đổi/tệp đính kèm) hoặc để tồn tại ở `BACKLOG`/`TODO` — làm nhiễu bảng Kanban, sai lệch số lượng quá hạn (Overdue) và làm giảm giả tạo tỷ lệ hoàn thành KPI của nhân sự/dự án.
2. **Thiếu mốc Ngày bắt đầu thực hiện (`startDate` / `startedAt`):** Hệ thống chưa ghi nhận thời điểm thực tế công việc được bắt đầu triển khai, gây khó khăn cho việc theo dõi tiến độ, lập kế hoạch và đánh giá thời gian xử lý thực tế (Cycle Time) giữa lúc bắt đầu (`IN_PROGRESS`) và lúc hoàn thành (`DONE`).

### Đối tượng người dùng
- **Nhân viên thực thi (Member / Developer / QA):** Cập nhật trạng thái công việc, nhập lý do khi hủy task, theo dõi và điều chỉnh ngày bắt đầu thực hiện của công việc được giao trên Board và My Work.
- **Quản lý dự án / Trưởng nhóm / Admin (Project Owner / Admin / Team Leader):** Kiểm soát danh sách công việc bị hủy kèm lý do minh bạch, xem báo cáo KPI/Overdue chính xác không bị nhiễu bởi task hủy, và theo dõi mốc bắt đầu thực tế trên Dashboard/Reports/Sprints.
- **Người xem (Viewer):** Xem thông tin trạng thái "Hủy", lý do hủy và ngày bắt đầu thực hiện ở chế độ chỉ đọc (không có quyền chỉnh sửa).

### Giá trị mang lại
- **Minh bạch lịch sử & gọn gàng Kanban:** Bảo toàn toàn bộ dữ liệu trao đổi, file đính kèm và lý do dừng việc khi hủy task, đồng thời giữ bảng Kanban mặc định sạch sẽ, tập trung vào công việc đang chạy.
- **Số liệu Overdue & KPI trung thực:** Loại bỏ hoàn toàn tác động sai lệch của các công việc đã hủy khỏi chỉ số quá hạn, tỷ lệ hoàn thành và workload cá nhân/dự án.
- **Đo lường tiến độ thực tế:** Ghi nhận tự động thời điểm bắt đầu làm (`IN_PROGRESS`) mà không làm mất dữ liệu ngày bắt đầu đã được người dùng chủ động thiết lập từ trước.

---

## 2. Mục tiêu (Goals) & Non-goals

### Mục tiêu (Goals)
- **G1 — Chuẩn hóa trạng thái "Hủy" (`CANCELLED`):** Bổ sung trạng thái `CANCELLED` (nhãn tiếng Việt: `Đã hủy` hoặc `Hủy`) vào mô hình dữ liệu `Task`, API, bộ lọc và các màn hình hiển thị công việc.
- **G2 — Bắt buộc lý do hủy:** Đảm bảo 100% thao tác chuyển công việc sang `CANCELLED` (qua UI hoặc API) đều phải có lý do hủy hợp lệ (`cancelReason`), lưu kèm thời điểm hủy (`cancelledAt`) và ghi nhận vào `Activity` log.
- **G3 — Làm sạch Kanban mặc định & Bảo toàn khả năng tra cứu:** Ẩn các task `CANCELLED` trên Kanban Board mặc định; cung cấp cơ chế lọc/hiển thị rõ ràng để người dùng vẫn xem lại và khôi phục khi cần.
- **G4 — Loại trừ `CANCELLED` khỏi Overdue & KPI:** Cập nhật toàn bộ logic tính toán quá hạn (Overdue), tỷ lệ hoàn thành (Completion Rate), tỷ lệ đúng hạn (On-time Rate), workload và thống kê Sprint/Dashboard/Reports/MyWork để không tính các task đã hủy vào mẫu số KPI hoặc danh sách trễ hạn.
- **G5 — Quản lý Ngày bắt đầu thực hiện (`startDate` / `startedAt`):** Cho phép người dùng nhập/sửa/xóa thủ công ngày giờ bắt đầu thực hiện trên Task Detail (và API); tự động điền thời điểm hiện tại khi task chuyển sang `IN_PROGRESS` **chỉ khi** trường này chưa có giá trị.

### Non-goals (Ngoài phạm vi đợt này)
- **NG1:** Không xây dựng quy trình phê duyệt nhiều cấp (approval workflow) trước khi hủy task — thành viên có quyền sửa task (`canEditTask`) có thể hủy trực tiếp kèm lý do.
- **NG2:** Không tự động backfill (điền ngược) ngày bắt đầu thực hiện cho các task cũ đã có trong DB từ trước khi phát hành tính năng.
- **NG3:** Không thay đổi vòng đời `Project.status` (vốn đã có `CANCELLED` ở `src/lib/constants.ts`) hay `CustomerTicket.status`.
- **NG4:** Không xây dựng biểu đồ Gantt/Timeline hoàn chỉnh trong đợt này (chỉ chuẩn hóa dữ liệu và giao diện nhập/hiển thị `startDate`/`startedAt`).
- **NG5:** Không chuyển đổi hàng loạt công việc (bulk cancel) trong đợt này trừ khi mở rộng sau.

---

## 3. Phạm vi tác động (Hệ thống, API & Màn hình)

### 3.1. Dữ liệu & Backend Schema (`prisma/schema.prisma`, `src/lib/types.ts`, `src/lib/constants.ts`)
- Mở rộng danh sách trạng thái `Task.status` (hiện là `BACKLOG | TODO | IN_PROGRESS | IN_REVIEW | DONE`) thêm `CANCELLED`.
- Bổ sung trên model `Task` (PostgreSQL 17 `WorkingManager`):
  - Trường lưu ngày bắt đầu thực hiện (`startDate` / `startedAt` — thống nhất đặt tên trường chính xác trong Technical Design tại Bước 1.6, đảm bảo tương thích `TaskDto`).
  - Trường lưu lý do hủy (`cancelReason`, `String? @db.Text`).
  - Trường lưu thời điểm hủy (`cancelledAt`, `DateTime?`).
- Cập nhật `STATUSES` trong `src/lib/constants.ts` và type `TaskDto` trong `src/lib/types.ts` (lưu ý tách biệt rõ trạng thái đang mở `OPEN_STATUSES` và trạng thái kết thúc gồm `DONE` và `CANCELLED`).

### 3.2. Backend APIs
- `src/app/api/tasks/[taskId]/route.ts` & `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts` (`GET`, `PATCH`): validate trạng thái `CANCELLED` bắt buộc `cancelReason`, xử lý `cancelledAt`, xử lý `startDate`/`startedAt` (nhập tay + auto-fill khi chuyển sang `IN_PROGRESS` nếu đang `null`), ghi `Activity` log, phát sự kiện realtime (`publish`) và gửi thông báo (`notifyTaskStatusChanged`).
- `src/app/api/projects/[projectId]/tasks/route.ts` (`GET`, `POST`): hỗ trợ tạo task kèm `startDate`/`startedAt` (nếu tạo trực tiếp ở `IN_PROGRESS` mà chưa nhập thì tự điền) và validate nếu tạo trực tiếp trạng thái `CANCELLED` (hoặc không khuyến khích tạo mới ở `CANCELLED`, nếu API nhận thì vẫn phải bắt buộc `cancelReason`).
- `src/app/api/board/route.ts` (và các API board liên quan): trả về đầy đủ dữ liệu hoặc hỗ trợ lọc `CANCELLED` nhất quán với Kanban Board.
- `src/app/api/my-work/route.ts`: loại trừ `CANCELLED` khỏi `overdueCount`, `dueTodayCount`, và `total` active hoặc tách bộ đếm riêng rõ ràng.
- `src/app/api/me/stats/route.ts`: loại trừ `CANCELLED` khỏi `OPEN_STATUSES`, `overdue`, mẫu số tính `completionRate` / `onTimeRate`, và thống kê `projectDist` / `memberDist`.
- `src/app/api/projects/[projectId]/dashboard/route.ts`: loại trừ `CANCELLED` khỏi `overdueTasks`, `urgentTasks`, `urgentAndOverdueList`, và mẫu số tính tỷ lệ hoàn thành (`completionRate`, `pointsCompletionRate`).
- `src/app/api/projects/[projectId]/reports/route.ts`: loại trừ `CANCELLED` khỏi open tasks, overdue và điều chỉnh burndown/velocity/completion rate để không tính task đã hủy là việc còn tồn đọng hoặc chưa hoàn thành.
- API Sprints (nếu có endpoint tính điểm/tiến độ sprint): loại trừ task `CANCELLED` khỏi backlog/remaining points và tỷ lệ hoàn thành sprint.

### 3.3. Frontend Screens & Components
- **Task Detail Dialog (`src/components/board/task-dialog.tsx`):**
  - Dropdown trạng thái bổ sung lựa chọn **Hủy (`CANCELLED`)**.
  - Hiển thị khối/dialog nhập **Lý do hủy bắt buộc** khi người dùng chuyển sang `CANCELLED`; hiển thị banner/thông tin **Lý do hủy** & **Thời gian hủy** khi mở một task đang ở trạng thái `CANCELLED`.
  - Bổ sung control nhập/chỉnh sửa/xóa **Ngày bắt đầu thực hiện (`startDate`/`startedAt`)**.
- **New Task Dialog (`src/components/board/new-task-dialog.tsx`):**
  - Cho phép nhập tùy chọn **Ngày bắt đầu thực hiện** khi tạo công việc mới (nếu chọn trạng thái khởi tạo là `IN_PROGRESS` mà để trống thì tự động điền khi lưu).
- **Kanban Board (`/board` — `src/app/board/page.tsx` và các board components, legacy redirect `src/app/projects/[projectId]/board/page.tsx`):**
  - Mặc định ẩn toàn bộ công việc `CANCELLED` khỏi các cột Kanban.
  - Bổ sung bộ lọc/tùy chọn xem các công việc đã hủy (ví dụ: trong bộ lọc trạng thái hoặc nút/tab xem danh sách việc đã hủy) để người dùng có thể kiểm tra và mở lại `TaskDialog` khi cần.
  - Card hiển thị (`src/components/board/task-card.tsx`): hiển thị badge trạng thái/ngày bắt đầu nếu phù hợp mà không làm rối thẻ.
- **Việc của tôi (`/my-work` — `src/app/my-work/my-work-view.tsx`):**
  - Mặc định ẩn hoặc tách biệt nhóm việc `CANCELLED` khỏi danh sách việc cần làm / quá hạn; hỗ trợ lọc để xem lại khi cần; không cho phép quick-toggle hoàn thành nhầm trên task đã hủy.
- **Project Dashboard (`/projects/[projectId]/dashboard`), Reports (`/projects/[projectId]/reports`), My Stats (`/projects/[projectId]/my-stats`), Sprints (`/projects/[projectId]/sprints`):**
  - Cập nhật thẻ số liệu, biểu đồ phân bố trạng thái, danh sách quá hạn và chỉ số KPI nhất quán với quy tắc loại trừ `CANCELLED`.

---

## 4. Quy tắc nghiệp vụ chi tiết

### 4.1. Nhóm tính năng 1 — Trạng thái "Hủy" (`CANCELLED`)

1. **Định nghĩa trạng thái & Hiển thị:**
   - Mã trạng thái: `CANCELLED`.
   - Nhãn hiển thị: `Đã hủy` (hoặc `Hủy` — thống nhất xuyên suốt UI tại Bước 1.2/1.3).
   - Màu sắc phân biệt: Tông trung tính (ví dụ Slate `#64748b`), nhất quán với `PROJECT_STATUSES.CANCELLED` trong `src/lib/constants.ts`.
2. **Bắt buộc lý do hủy (`cancelReason`):**
   - Mọi thao tác chuyển trạng thái từ trạng thái khác sang `CANCELLED` (dù thao tác trong `TaskDialog`, kéo thả nếu có, hay gọi `PATCH` API trực tiếp) **bắt buộc** phải truyền kèm `cancelReason` không rỗng sau khi `.trim()`.
   - Độ dài khuyến nghị: tối thiểu ≥ 3 ký tự (hoặc tối thiểu không rỗng sau trim, giới hạn tối đa ≤ 1000 ký tự — BA/TL chốt ngưỡng cụ thể ở Bước 1.2/1.6).
   - Nếu thiếu `cancelReason` hoặc chỉ chứa khoảng trắng: UI chặn lưu và hiển thị thông báo lỗi rõ ràng; API trả về HTTP `400 Bad Request` kèm thông báo lỗi tiếng Việt cụ thể.
   - Khi chuyển sang `CANCELLED` thành công: hệ thống tự động gán `cancelledAt = now()` và đặt `completedAt = null` (vì task bị hủy không phải hoàn thành).
3. **Kanban Board — Ẩn mặc định & Cơ chế xem lại:**
   - Khi người dùng truy cập Kanban Board (`/board`) ở trạng thái mặc định (chưa bật bộ lọc xem việc đã hủy), các công việc có `status === "CANCELLED"` **không được hiển thị** trên các cột Kanban (cột trạng thái mặc định vẫn là 5 cột luồng làm việc chính `BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, không làm phình chiều ngang board).
   - Người dùng có thể chủ động bật bộ lọc trạng thái (chọn "Đã hủy" / bật toggle "Hiển thị việc đã hủy") hoặc chuyển sang chế độ danh sách/tab để xem lại các công việc đã hủy, đọc lý do hủy hoặc mở chi tiết để khôi phục.
   - Không hiển thị nút/hành động kéo thả từ cột chính vào cột `CANCELLED` trên Kanban mặc định (việc hủy thực hiện qua Task Detail hoặc action có dialog nhập lý do).
4. **Loại trừ khỏi Overdue & KPI:**
   - **Overdue (Quá hạn):** Task có `status === "CANCELLED"` **không bao giờ** bị tính là quá hạn, bất kể `dueDate < today` hay chưa có `completedAt`.
   - **Urgent / Việc cần xử lý:** Task `CANCELLED` không được đếm vào danh sách việc khẩn cấp cần xử lý hoặc việc đang mở (`OPEN_STATUSES`).
   - **KPI & Tỷ lệ hoàn thành (`completionRate`, `pointsCompletionRate`, `onTimeRate`):**
     - Mẫu số KPI ("Tổng công việc hiệu lực" / "Tổng Story Points hiệu lực") **loại trừ** các task `CANCELLED`:
       `Tổng hiệu lực = Tổng tất cả task - Số task CANCELLED`.
     - `Tỷ lệ hoàn thành = Số task DONE / Tổng hiệu lực × 100%` (nếu `Tổng hiệu lực === 0` thì trả về `0%`).
     - Các bảng thống kê phân bố trạng thái (`statusDistribution`) có thể hiển thị số lượng task `CANCELLED` như một mục tham khảo riêng, nhưng không gộp vào `open` hay làm giảm `completionRate`.
5. **Activity Log & Thông báo:**
   - Khi hủy task, ghi `Activity` với `action = "STATUS_CHANGED"` (hoặc chi tiết bao gồm tên trạng thái mới và nội dung `cancelReason`) để vết kiểm toán lưu lại đầy đủ ai đã hủy, lúc nào và vì sao.
   - Kích hoạt realtime `publish` để đồng bộ cache/UI và giữ cơ chế thông báo thay đổi trạng thái hiện có.

### 4.2. Nhóm tính năng 2 — Ngày bắt đầu thực hiện (`startDate` / `startedAt`)

1. **Cho phép nhập và chỉnh sửa thủ công:**
   - Trong `TaskDialog` (Task Detail), hiển thị trường **Ngày bắt đầu thực hiện** ngay cạnh hoặc cùng nhóm thông tin thời gian với `dueDate` (Hạn chót).
   - Người dùng có quyền sửa task (`canEditTask`) có thể nhập mới, chỉnh sửa ngày/giờ bắt đầu thực hiện, hoặc xóa trống giá trị này bất kỳ lúc nào (ở mọi trạng thái hợp lệ).
   - API `POST` (tạo task) và `PATCH` (cập nhật task) chấp nhận giá trị ngày/giờ hợp lệ (ISO string) hoặc `null` để xóa.
2. **Quy tắc tự động điền khi chuyển sang `IN_PROGRESS` (KHÔNG ghi đè):**
   - Khi một công việc chuyển trạng thái từ bất kỳ trạng thái nào khác (ví dụ `BACKLOG`, `TODO`, `IN_REVIEW`, `DONE`, `CANCELLED`) sang `IN_PROGRESS`:
     - **Nếu trường ngày bắt đầu thực hiện đang trống (`null`)** và request cập nhật không truyền lên một giá trị cụ thể khác → hệ thống **tự động điền** thời điểm hiện tại (`now()`).
     - **Nếu trường ngày bắt đầu thực hiện đã có giá trị từ trước** (do người dùng nhập tay trước đó hoặc đã tự động ghi nhận ở lần triển khai trước) → hệ thống **TUYỆT ĐỐI KHÔNG ghi đè** giá trị đang có.
     - **Nếu người dùng vừa nhập/chỉnh sửa thủ công giá trị mới trong cùng thao tác chuyển sang `IN_PROGRESS`** → hệ thống **ưu tiên lưu giá trị người dùng vừa nhập**.
3. **Hiển thị trực quan:**
   - Hiển thị định dạng ngày/giờ dễ đọc theo chuẩn tiếng Việt hiện có của hệ thống (nhất quán với `dueDate` và `completedAt`).
   - Ghi nhận vào `Activity` log khi người dùng thay đổi thủ công ngày bắt đầu thực hiện (hoặc hệ thống tự động thiết lập lần đầu).

---

## 5. Edge Cases & Quy tắc xử lý đặc biệt

| # | Tình huống (Edge Case) | Quy tắc xử lý bắt buộc |
|---|---|---|
| EC1 | **Khôi phục task từ `CANCELLED` sang trạng thái khác** (VD: `TODO`, `IN_PROGRESS`, `BACKLOG`) | - Cho phép người dùng mở task đã hủy từ bộ lọc/danh sách và đổi trạng thái về lại trạng thái làm việc.<br>- Đặt `cancelledAt = null`.<br>- Xóa `cancelReason` trên trường hiện tại của `Task` (`cancelReason = null`) **nhưng vẫn bảo toàn lý do hủy cũ trong bảng `Activity`** (đã ghi lúc hủy) và ghi thêm `Activity` mới ghi nhận khôi phục từ `Đã hủy` → `[Trạng thái mới]`.<br>- Nếu khôi phục thẳng từ `CANCELLED` sang `IN_PROGRESS` mà `startDate`/`startedAt` đang `null`: áp dụng đúng rule auto-fill (điền `now()`, không ghi đè nếu trước đó đã từng có).<br>- Task sau khi khôi phục lập tức xuất hiện lại trên Kanban Board và được tính lại vào Overdue/KPI bình thường. |
| EC2 | **Chỉnh sửa thông tin khác trên task đang ở trạng thái `CANCELLED`** | - Nếu task đang là `CANCELLED` và người dùng sửa `cancelReason` (vẫn phải không rỗng) → cho phép lưu.<br>- Nếu không đổi trạng thái (vẫn giữ `CANCELLED`) và không gửi `cancelReason` trong payload `PATCH` một phần → giữ nguyên `cancelReason` hiện có trong DB (chỉ bắt buộc `cancelReason` không rỗng khi chuyển sang `CANCELLED` hoặc khi payload gửi `cancelReason` là chuỗi rỗng/`null` trong lúc trạng thái đích là `CANCELLED`). |
| EC3 | **Chuyển trạng thái từ `DONE` ↔ `CANCELLED`** | - `DONE` → `CANCELLED`: bắt buộc nhập `cancelReason`, đặt `cancelledAt = now()`, đặt `completedAt = null`.<br>- `CANCELLED` → `DONE`: xóa `cancelledAt = null`, `cancelReason = null`, đặt `completedAt = now()`. |
| EC4 | **Người dùng cố tình xóa trống (`null`) `startDate`/`startedAt` khi task đang ở trạng thái `IN_PROGRESS`** | - Khi task **đã đang** ở `IN_PROGRESS` (`task.status === "IN_PROGRESS"`) và người dùng chủ động xóa `startDate`/`startedAt` về `null` rồi bấm Lưu: hệ thống phải **tôn trọng thao tác xóa, lưu giá trị `null`** và **không** tự động điền lại ngay lúc đó (vì auto-fill chỉ kích hoạt khi có sự kiện *chuyển trạng thái sang `IN_PROGRESS`* từ trạng thái khác `IN_PROGRESS`). |
| EC5 | **Thao tác lặp lại: `TODO` → `IN_PROGRESS` → `TODO` → `IN_PROGRESS`** | - Lần 1 (`TODO` → `IN_PROGRESS`, chưa có `startDate`): tự động điền `T1`.<br>- Chuyển về `TODO`: **giữ nguyên `T1`** (không tự ý xóa `startDate` đã ghi nhận).<br>- Lần 2 (`TODO` → `IN_PROGRESS`): vì `startDate` đang là `T1` (đã có giá trị) → **giữ nguyên `T1`, không ghi đè thành `T2`**. |
| EC6 | **Mối quan hệ giữa `startDate`/`startedAt` và `dueDate`** | - Không chặn cứng nếu `startDate > dueDate` (vì thực tế có thể task bị trễ hạn mới bắt đầu làm hoặc gia hạn/chỉnh tay), nhưng có thể hiển thị cảnh báo trực quan nhẹ trên UI nếu ngày bắt đầu sau hạn chót để người dùng kiểm tra lại. |
| EC7 | **Tương thích dữ liệu cũ trong DB PostgreSQL (`WorkingManager`)** | - Các task hiện hữu trước migration có `startDate`/`startedAt = NULL`, `cancelReason = NULL`, `cancelledAt = NULL`.<br>- Hệ thống hiển thị trạng thái "Chưa đặt" / trống cho ngày bắt đầu trên UI mà không gây lỗi null-pointer hoặc sai định dạng ngày.<br>- Không chạy script tự động gán `startDate = createdAt` cho task cũ vì `createdAt` không phản ánh đúng thời điểm bắt đầu thực hiện.<br>- Các truy vấn lọc Overdue/KPI phải xử lý an toàn chỉ với điều kiện `status NOT IN ('DONE', 'CANCELLED')` hoặc `status !== 'CANCELLED'`. |
| EC8 | **Phân quyền (`Viewer` vs `Member`/`Admin`)** | - Tài khoản `VIEWER` trong dự án không được phép chuyển trạng thái sang `CANCELLED`, không được khôi phục task hủy, và không được chỉnh sửa `startDate`/`startedAt` (API trả `403`, UI vô hiệu hóa control). |
| EC9 | **Cache SWR (`src/lib/tab-cache.ts`) & Realtime SSE** | - Sau khi hủy/khôi phục task hoặc cập nhật `startDate`/`startedAt`, cần invalidate/mutate cache của cả Board (`/api/board`), My Work (`/api/my-work`), Project Dashboard và Reports để số liệu không bị lệch giữa các tab. |

---

## 6. User Story (sơ lược — BA sẽ chi tiết hóa)

- **US-01:** Là **Thành viên dự án**, tôi muốn chuyển một công việc sang trạng thái **Đã hủy (`CANCELLED`)** và nhập bắt buộc **Lý do hủy**, để dừng công việc không còn phù hợp mà vẫn giữ được lịch sử minh bạch cho cả nhóm.
- **US-02:** Là **Thành viên dự án**, tôi muốn bảng **Kanban Board mặc định ẩn các việc đã hủy** nhưng vẫn có bộ lọc để xem lại và khôi phục khi cần, để bảng làm việc luôn gọn gàng mà không bị mất dấu công việc.
- **US-03:** Là **Quản lý dự án / Trưởng nhóm**, tôi muốn các công việc **Đã hủy** bị loại trừ khỏi danh sách **Quá hạn (Overdue)** và **chỉ số KPI hoàn thành** trên Dashboard/Reports/MyWork/Sprints, để đánh giá đúng hiệu suất thực tế của đội ngũ.
- **US-04:** Là **Thành viên dự án**, tôi muốn **nhập/sửa/xóa thủ công Ngày bắt đầu thực hiện** trong chi tiết công việc và để hệ thống **tự động điền khi chuyển sang Đang thực hiện (nếu chưa có)** mà không ghi đè giá trị tôi đã nhập, để ghi nhận chính xác mốc bắt đầu làm việc với ít thao tác nhất.

---

## 7. Acceptance Criteria (mức cao)

- [ ] **AC1 — Trạng thái `CANCELLED` & Lý do hủy bắt buộc:** Người dùng có thể chọn trạng thái `CANCELLED` trong Task Detail; cả UI và API đều từ chối lưu nếu thiếu lý do hủy hợp lệ (`cancelReason`), đồng thời lưu `cancelledAt` và ghi `Activity` log.
- [ ] **AC2 — Kanban Board ẩn mặc định & lọc xem lại:** Trên Kanban Board (`/board`), task `CANCELLED` không xuất hiện ở chế độ mặc định; khi bật bộ lọc/chế độ xem việc đã hủy thì hiển thị đầy đủ để xem lý do hoặc khôi phục về trạng thái khác.
- [ ] **AC3 — Loại trừ `CANCELLED` khỏi Overdue & KPI:** Trên `/my-work`, `/api/me/stats`, `/projects/[projectId]/dashboard`, `/projects/[projectId]/reports` và Sprints, task `CANCELLED` không bị tính là quá hạn, không nằm trong danh sách việc khẩn cấp/cần xử lý, và không nằm trong mẫu số tính tỷ lệ hoàn thành.
- [ ] **AC4 — Khôi phục task từ `CANCELLED`:** Khi chuyển task từ `CANCELLED` về trạng thái làm việc khác, `cancelledAt` và `cancelReason` hiện tại được xóa sạch (lịch sử vẫn còn trong Activity log), task hiển thị lại trên Kanban và được tính lại vào KPI/Overdue.
- [ ] **AC5 — Quản lý `startDate`/`startedAt` thủ công & tự động:** Người dùng sửa/xóa được Ngày bắt đầu thực hiện trong Task Detail (và API); khi chuyển trạng thái sang `IN_PROGRESS` mà trường này đang trống (`null`), hệ thống tự động điền ngày giờ hiện tại; nếu trường đã có giá trị (hoặc vừa được người dùng nhập trong cùng lần lưu), hệ thống giữ nguyên không ghi đè.
- [ ] **AC6 — Tương thích dữ liệu cũ & phân quyền:** Các task cũ trong DB có trường mới ở giá trị `null` hoạt động bình thường trên tất cả màn hình; tài khoản `VIEWER` bị chặn chỉnh sửa trên cả UI và API (`403`).

---

## 8. Metric đo lường thành công

- **Độ chính xác KPI & Overdue:** 0% task có trạng thái `CANCELLED` xuất hiện trong bộ đếm Overdue hoặc làm giảm mẫu số KPI hoàn thành trên Dashboard, Reports, My Work, My Stats.
- **Tỷ lệ tuân thủ lý do hủy:** 100% task chuyển sang `CANCELLED` đều có `cancelReason` hợp lệ và `cancelledAt` khác `null` trong DB.
- **Tỷ lệ ghi nhận ngày bắt đầu:** 100% task mới chuyển sang `IN_PROGRESS` đều có giá trị `startDate`/`startedAt` (trừ trường hợp người dùng chủ động xóa sau khi đã ở `IN_PROGRESS`), và 0% trường hợp bị ghi đè mất ngày bắt đầu đã nhập trước đó.
- **Không phát sinh lỗi hồi quy (Regression):** 0 lỗi P0/P1 trên luồng kéo thả Kanban, tạo/sửa task, và migration dữ liệu PostgreSQL hiện có.

---

## 9. Rủi ro / Câu hỏi mở

1. **R1 — Quy ước tên trường DB (`startDate` vs `startedAt`):** Model `Sprint` hiện dùng `startDate`, trong khi `Task` dùng `completedAt` (và `dueDate`). Technical Design (Bước 1.6) cần chốt một tên cột chính thức trên Prisma/PostgreSQL (ưu tiên `startedAt` hoặc `startDate`, khuyến nghị nhất quán với `completedAt`/`cancelledAt` hoặc alias DTO rõ ràng để tránh nhầm lẫn giữa UI/API).
2. **R2 — Ngữ nghĩa UI nhập ngày bắt đầu (Chỉ ngày `YYYY-MM-DD` hay cả Ngày + Giờ):** Vì `auto-fill` ghi nhận "ngày giờ hiện tại", BA & UI/UX Designer (Bước 1.2–1.3) cần chốt control hiển thị trên UI là `Date` hay `DateTime` (tương đồng với cách `dueDate` đang hiển thị trong `TaskDialog`) để người dùng nhập tay thuận tiện mà không mất thông tin giờ khi auto-fill.
3. **R3 — Xử lý Quick-Toggle & Kéo thả trên Kanban / MyWork:** Trên MyWork có nút tick nhanh chuyển `DONE ↔ IN_PROGRESS`; cần đảm bảo với task `CANCELLED` thì nút quick-toggle bị ẩn/vô hiệu hóa, còn khi chuyển từ `TODO` → `IN_PROGRESS` qua kéo thả Kanban Board thì backend vẫn tự động kích hoạt rule auto-fill `startDate`/`startedAt` và đồng bộ lại lên state frontend ngay lập tức.
4. **R4 — Hiển thị `CANCELLED` trong Sprint Burndown:** Khi một task trong Active Sprint bị chuyển sang `CANCELLED`, cần thống nhất trong Bước 1.2/1.6 rằng tổng Story Points hiệu lực của Sprint giảm tương ứng để biểu đồ Burndown không bị treo điểm ảo ở cuối Sprint.
