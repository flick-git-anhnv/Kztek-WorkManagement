---
task: board-list-view-bulk-edit
created: 2026-12-04
updated: 2026-12-04
status: in-progress
workflow: WF-FEATURE
priority: P2
branch: feature/board-import-list-view  # làm chung 1 nhánh, 1 PR với PLAN-import-task-sprint
---

# PLAN MASTER: Chế độ xem Danh sách, chọn nhiều và sửa hàng loạt cho Board công việc

> Trạng thái: **ĐÃ DUYỆT (2026-12-04)**. Làm chung nhánh `feature/board-import-list-view` với PLAN Import, 1 PR, có điểm kiểm tra (leader review) sau phần Import và sau phần Danh sách.

## Mô tả
Bổ sung chế độ xem **Danh sách** song song với Kanban tại Board công việc (`/board`). Người dùng có thể **chọn nhiều task** và **đổi thông tin hàng loạt**, kể cả **xóa hàng loạt** khi có quyền.

## Nguồn yêu cầu
- Yêu cầu gốc: "Gợi ý bổ sung chế độ xem dạng danh sách cho Board công việc: hiển thị dạng danh sách, cho phép chọn nhiều task, cho phép đổi thông tin hàng loạt".
- Các quyết định đã chốt với người yêu cầu:
  1. **Không sửa trực tiếp trong ô.** Muốn sửa một task thì chọn 1 task rồi dùng thanh thao tác hàng loạt, hoặc bấm vào dòng để mở **modal chi tiết như hiện tại**.
  2. **Cho phép xóa hàng loạt** khi người dùng có quyền xóa (`tasks.delete`).
  3. Người yêu cầu sẽ quyết định thời điểm triển khai sau khi xem phương án. Đề xuất làm trên nhánh riêng, sau tính năng Import.
- Agent chain: des → dev → tester → leader. Nếu có lỗi thì quay lại dev.
- Liên quan: `docs/plans/PLAN-import-task-sprint-2026-12-04/PLAN-MASTER.md`. Hai tính năng độc lập, cùng dùng chung cách gửi thông báo gộp.

## Phạm vi
| Làm | Không làm |
|---|---|
| Chuyển Kanban / Danh sách, bảng danh sách, nhóm, ẩn/hiện cột, chọn nhiều, thanh thao tác hàng loạt, sửa và xóa hàng loạt, hoàn tác (trừ xóa) | Sửa trực tiếp trong ô, kéo thả sắp xếp trong danh sách, xuất Excel từ danh sách (có thể làm sau) |

---

## 1. Hiển thị dạng Danh sách
- Nút chuyển `Kanban | Danh sách` trên toolbar `src/app/board/board-view.tsx`. Lựa chọn được giữ trên URL `?view=list` và nhớ theo từng người dùng (localStorage).
- **Dùng chung bộ lọc và sắp xếp** với Kanban: tìm kiếm, sprint, trạng thái, người thực hiện, ưu tiên, loại, thời gian. Đổi chế độ xem không làm mất bộ lọc.
- **Các cột:**
  ☐, Mã (KZ-12), Tiêu đề, Dự án (chỉ hiện khi xem nhiều dự án), Loại, Trạng thái, Ưu tiên, Người thực hiện, Sprint, Hạn chót (quá hạn tô cam #F05922), Story points, Nhãn, Cập nhật lúc.
- **Sắp xếp:** bấm tiêu đề cột để sắp xếp, đồng bộ với `sortBy` / `sortOrder` sẵn có.
- **Nhóm theo:** Không nhóm / Trạng thái / Sprint / Người thực hiện / Dự án. Mỗi nhóm thu gọn được và có dòng tổng (số task, tổng story points).
- **Ẩn/hiện cột:** lựa chọn được nhớ theo người dùng.
- **Mở task:** bấm vào dòng (ngoài vùng checkbox) để mở **modal chi tiết task hiện tại** (`task-dialog.tsx`).
- **Hiệu năng:** chỉ hiển thị các dòng đang nhìn thấy (virtual scroll) khi có hơn 200 task.
- **Mobile:** hiển thị dạng thẻ rút gọn, nhấn giữ để bắt đầu chọn.
- **Trạng thái trống:** "Không có task khớp bộ lọc" kèm nút xoá bộ lọc.

## 2. Chọn nhiều task
- **Chọn từng dòng:** bằng checkbox. **Shift + click** để chọn liên tiếp một đoạn.
- **Chọn tất cả:** checkbox ở tiêu đề bảng chọn các task đang hiển thị. Có thêm lựa chọn "Chọn tất cả N task khớp bộ lọc".
- **Chọn theo nhóm:** checkbox ở đầu mỗi nhóm chọn cả nhóm.
- **Thanh thao tác:** hiện cố định ở cuối màn hình khi có từ 1 task được chọn:
  `Đã chọn 12 task · [Trạng thái] [Ưu tiên] [Loại] [Người thực hiện] [Sprint] [Hạn chót] [Story points] [Nhãn] [Xóa] · Bỏ chọn`
- **Chỉ chọn 1 task** vẫn dùng thanh này bình thường. Đây là cách sửa nhanh một task mà không cần sửa trong ô.
- **Bỏ chọn:** nhấn `Esc`. Lựa chọn vẫn được giữ khi đổi bộ lọc, và có chỉ báo "3 task đã chọn đang bị ẩn bởi bộ lọc".
- Các nút trên thanh thao tác **tự ẩn hoặc vô hiệu** nếu người dùng không có quyền tương ứng ở bất kỳ dự án nào trong lựa chọn. Nút bị vô hiệu có tooltip giải thích lý do.

## 3. Đổi thông tin hàng loạt
| Thao tác | Quyền cần có | Ràng buộc |
|---|---|---|
| Trạng thái | `tasks.move_status` | Chuyển sang Hoàn thành thì ghi `completedAt`; chuyển khỏi Hoàn thành thì xoá `completedAt` |
| Ưu tiên, Loại, Hạn chót, Story points | `tasks.edit` | Áp dụng cho mọi dự án. Hạn chót cho phép xoá (để trống) |
| Người thực hiện | `tasks.assign` | Chỉ cho chọn người là thành viên của **tất cả** các dự án có task đang được chọn, hoặc bỏ người thực hiện |
| Sprint | `tasks.edit` | Chỉ bật khi các task đã chọn **cùng một dự án**; có thể đưa về "Không sprint" |
| Nhãn | `tasks.edit` | Hai chế độ **Thêm nhãn** và **Gỡ nhãn**, không ghi đè toàn bộ nhãn hiện có. Chỉ bật khi các task đã chọn cùng một dự án |
| **Xóa** | `tasks.delete` | Xem mục 4 |

**Luồng thao tác:**
1. Chọn trường cần đổi và giá trị mới.
2. Hộp xác nhận hiển thị: *"Đổi trạng thái 12 task → Đang thực hiện. 2 task không có quyền sửa sẽ bị bỏ qua (KZ-3, OPS-8). 1 task đã ở trạng thái này."*
3. Bấm **Áp dụng**.
4. Hiện thông báo kết quả: *"Đã cập nhật 9 · Không thay đổi 1 · Bỏ qua 2 (không có quyền)"*, kèm nút **Hoàn tác** trong 10 giây.

Task đã có sẵn giá trị mới được tính là **"Không thay đổi"**: không ghi Activity và không gửi thông báo.

## 4. Xóa hàng loạt
- Nút **Xóa** chỉ hiện khi người dùng có `tasks.delete` ở ít nhất một dự án trong lựa chọn.
- Hộp xác nhận:
  - liệt kê số task sẽ bị xóa và số task bị bỏ qua do không có quyền;
  - cảnh báo dữ liệu đi kèm sẽ mất (comment, subtask, file đính kèm);
  - bắt **gõ đúng số lượng task** để xác nhận.
- Task đang liên kết với **Ticket khách hàng** (`customerTicket`): bỏ qua và báo lý do. Có thể đổi thành gỡ liên kết rồi xóa (cần chốt lại).
- **Không có Hoàn tác cho xóa.** Đây là thao tác vĩnh viễn, giống nút xóa task hiện tại.
- Kết quả: *"Đã xóa 10 · Bỏ qua 2 (không có quyền: KZ-3, OPS-8)"*.
- Giới hạn tối đa 200 task mỗi lần xóa.

## 5. API
`PATCH /api/tasks/bulk`
- Body: `{ taskIds: string[] (1–200), changes: { status?, priority?, type?, dueDate?, storyPoints?, assigneeId?, sprintId?, addLabelIds?, removeLabelIds? } }`
- Server:
  - nạp các task, nhóm theo dự án;
  - kiểm tra quyền **từng dự án** theo từng trường thay đổi (`checkUserPermission`);
  - kiểm tra ràng buộc: người thực hiện là thành viên dự án, sprint và nhãn thuộc đúng dự án;
  - ghi trong **một transaction**, ghi Activity cho từng task có thay đổi.
- Sau khi ghi:
  - phát `TASK_CHANGED` hoặc `TASKS_BULK_CHANGED` cho từng dự án bị ảnh hưởng;
  - **thông báo gộp:** mỗi người được giao nhận một thông báo, ví dụ "Bạn được giao 8 công việc"; đổi trạng thái hàng loạt gửi một thông báo tiến độ gộp cho mỗi người liên quan.
- Response: `{ updated: [...], unchanged: [...], skipped: [{ taskId, key, reason }], undoId }`.
  **Hoàn tác:** gọi lại `PATCH /api/tasks/bulk` với `{ undoId }`. Giá trị cũ giữ ở server (RAM, 10 phút) thay cho trường `previous`, để client không sửa được `completedAt`; task đã bị người khác đổi sau đó thì bỏ qua.

`DELETE /api/tasks/bulk`
- Body: `{ taskIds: string[] (1–200) }`
- Kiểm tra quyền `tasks.delete` theo từng dự án, ghi trong transaction, phát sự kiện realtime.
- Response: `{ deleted: [...], skipped: [{ taskId, key, reason }] }`.

Cả hai API đều áp dụng rate-limit (`src/lib/rate-limit.ts`).

## 6. File dự kiến
| File | Vai trò |
|---|---|
| `src/app/board/board-view.tsx` | Nút chuyển chế độ xem, đọc `?view=list`, dùng chung bộ lọc |
| `src/components/board/list-view/task-list-view.tsx` | Bảng danh sách, nhóm, virtual scroll |
| `src/components/board/list-view/column-settings.tsx` | Ẩn/hiện cột |
| `src/components/board/list-view/use-task-selection.ts` | Quản lý lựa chọn (shift-click, chọn tất cả, chọn theo nhóm, Esc) |
| `src/components/board/list-view/bulk-action-bar.tsx` | Thanh thao tác hàng loạt và các popover chọn giá trị |
| `src/components/board/list-view/bulk-confirm-dialog.tsx` | Hộp xác nhận sửa và xóa |
| `src/app/api/tasks/bulk/route.ts` | API PATCH và DELETE hàng loạt |
| `src/lib/notifications.ts` | Hàm thông báo gộp (dùng chung với Import) |

---

## Phases & Steps

### Phase 1: Thiết kế (des)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 1.1 | Nút chuyển Kanban / Danh sách, bố cục bảng, nhóm, ẩn/hiện cột, trạng thái trống, mobile | des | ✅ |
| 1.2 | Checkbox, chọn đoạn, chọn tất cả, thanh thao tác hàng loạt (nút bị vô hiệu + tooltip) | des | ✅ |
| 1.3 | Popover chọn giá trị cho từng trường, hộp xác nhận sửa và xóa, thông báo kết quả, nút Hoàn tác | des | ✅ |
| 1.4 | Bàn giao đặc tả: màu KZTEK, dark mode, trạng thái loading / lỗi | des | ✅ |

### Phase 2: Hiện thực (dev)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 2.1 | API `PATCH /api/tasks/bulk` (quyền theo dự án, ràng buộc, transaction, Activity, `previous`) | dev | ✅ |
| 2.2 | API `DELETE /api/tasks/bulk` (quyền, task có ticket, transaction) | dev | ✅ |
| 2.3 | Thông báo gộp (người được giao, tiến độ) | dev | ✅ |
| 2.4 | `task-list-view` + chuyển chế độ xem trong `board-view.tsx`, dùng chung bộ lọc | dev | ✅ |
| 2.5 | Quản lý lựa chọn và thanh thao tác hàng loạt, hộp xác nhận, Hoàn tác | dev | ✅ |
| 2.6 | Virtual scroll, giao diện mobile | dev | ✅ |

### Phase 3: Kiểm thử (tester)
> Đã thử với Prisma giả lập và trình duyệt headless. Chưa thử trên PostgreSQL thật, realtime giữa hai tab, gửi email/Zalo/Discord thật.

| # | Bước | Agent | Status |
|---|------|-------|--------|
| 3.1 | `tsc --noEmit`, `npm run lint` | tester | ✅ |
| 3.2 | Sửa hàng loạt: từng trường, task "Không thay đổi", nhiều dự án (vô hiệu Sprint và Nhãn, lọc người thực hiện), thiếu quyền một phần | tester | ✅ |
| 3.3 | Hoàn tác trả đúng giá trị cũ; `completedAt` đúng khi chuyển vào/ra Hoàn thành | tester | ✅ |
| 3.4 | Xóa hàng loạt: có quyền / thiếu quyền / task có ticket / 201 task bị chặn | tester | ✅ |
| 3.5 | Thông báo gộp không gửi trùng; realtime cập nhật ở tab khác | tester | ⬜ |
| 3.6 | Hiệu năng với 1000 task; mobile | tester | ✅ |

### Phase 4: Nghiệm thu (leader)
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 4.1 | Đối chiếu 3 quyết định đã chốt (không sửa trong ô, xóa hàng loạt theo quyền, nhánh riêng) | leader | ✅ |
| 4.2 | Review bảo mật: kiểm tra quyền ở server theo từng dự án, không cho sửa task của dự án mà người dùng không phải thành viên | leader | ✅ |
| 4.3 | Review kiến trúc: dùng chung bộ lọc với Kanban, không trùng logic với PATCH task đơn | leader | ✅ |
| 4.4 | Kiểm tra màu KZTEK, kết luận Đạt / Chưa đạt | leader | ✅ |

### Phase 5: Bàn giao
| # | Bước | Agent | Status |
|---|------|-------|--------|
| 5.1 | Commit, push, tạo PR (khi được đồng ý) | main | ⬜ |

## Câu hỏi còn mở
1. Task đang liên kết Ticket khách hàng: **bỏ qua khi xóa** (đề xuất hiện tại) hay **gỡ liên kết rồi xóa**?
2. Có cần xuất Excel danh sách đang lọc (dùng lại `excel-common.ts`) trong lần này không?
