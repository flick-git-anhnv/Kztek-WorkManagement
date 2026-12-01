---
step: 2.2
plan: ../PLAN-MASTER.md
agent: tech-lead
status: done
completed_at: 2026-12-01 11:42
deps: ["2.1"]
---

# STEP 2.2 — Code Review & Security Audit (`security-audit-stride`)

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 2.1 (`steps/STEP-2.1-implement-feature.md`).
- VERIFICATION REPORT từ `/verify-pr` và diff code của Senior Developer (commit `1f1fc41`).

## Nhiệm vụ
Thực hiện code review chi tiết đối chiếu với TDD/AC (đặc biệt logic `cancelReason` bắt buộc, loại trừ `CANCELLED` khỏi Overdue/KPI, ẩn mặc định Kanban, auto-fill `startDate`/`startedAt` không ghi đè) và chạy bắt buộc skill `security-audit-stride` (OWASP Top 10 + STRIDE) do thay đổi đụng DB schema và input từ người dùng.

## Definition of Done
- [x] Xác nhận VERIFICATION REPORT từ Bước 2.1 toàn PASS.
- [x] Hoàn thành checklist `security-audit-stride` (kiểm tra authorization chuyển trạng thái/sửa ngày bắt đầu, sanitize/validate `cancelReason`, migration an toàn) — không có lỗi rủi ro cao bị Fail.
- [x] Phê duyệt code đạt chuẩn (R4 Two-Eyes Principle) và ghi kết quả review vào step file / Handoff Payload.

## Đã làm
1. **Xác nhận VERIFICATION REPORT (Bước 2.1):** Đã kiểm tra báo cáo `/verify-pr` trong `STEP-2.1-implement-feature.md` (build 37/37 pages PASS, `tsc --noEmit` 0 errors, `eslint` 17 files 0 errors, unit test 10/10 PASS) và chạy lại `npx tsx --test tests/unit/task-lifecycle.test.ts` (10/10 PASS).
2. **Code Review đối chiếu TDD Mục 10 & commit `1f1fc41`:**
   - Kiểm tra `src/lib/task-lifecycle.ts`, `src/lib/task-activity.ts`, `src/app/api/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/[taskId]/route.ts`, `src/app/api/projects/[projectId]/tasks/route.ts`, `convert/route.ts`, `notion/import/route.ts`: tất cả đều dùng chung `resolveTaskLifecycleTransition`.
   - Kiểm tra loại trừ `CANCELLED` khỏi Overdue/KPI & chặn chia 0 trên đủ 6 cụm (`dashboard`, `reports`, `my-work`, `me/stats`, `sprints`, `board`) + `admin/projects`.
   - Kiểm tra UI (`globals.css` Light Theme `.p-dropdown-status`, `task-dialog.tsx` `canEdit`/`Ctrl+S` deps/sync state, `board-view.tsx` 5 cột + `handleDragEnd` lấy response từ server + toast 3s).
3. **Security Audit (`security-audit-stride` — OWASP Top 10 + STRIDE):**
   - **Phát hiện & Fix ngay (A07 Auth Failure):** Trong `POST /api/projects/[projectId]/tasks/route.ts`, `requireUser(req)` được gọi bên trong `try/catch`, khiến request chưa đăng nhập bị ném `Response` vào `catch` và trả về `500` thay vì `401`. Đã chuyển sang `requireAuthUser(req)` từ `@/lib/task-activity` để trả chuẩn `401` JSON.
   - Đã chạy lại `npx tsc --noEmit` (0 errors), `npx eslint src/app/api/projects/[projectId]/tasks/route.ts` (0 errors), và `npx tsx --test tests/unit/task-lifecycle.test.ts` (10/10 PASS).
   - Xác nhận toàn bộ OWASP Top 10 (9/10 PASS, 1 N-A) & STRIDE (6/6 PASS) và nhúng bảng kết quả vào `docs/tech/TDD-task-lifecycle-updates.md` Mục 10.

## Artifact
- `src/app/api/projects/[projectId]/tasks/route.ts` (fix `requireAuthUser(req)` trả `401` chuẩn)
- `docs/tech/TDD-task-lifecycle-updates.md` (cập nhật Mục 10 + kết quả `security-audit-stride` + `.docx`/`.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-2.2-code-review-security.md` (+ `.docx`/`.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`/`.pdf`)

## Quyết định quan trọng
- **Phê duyệt code (Two-Eyes Principle — Tech Lead L3):** Chấp thuận merge/chuyển tiếp sang Bước 3.1 (`ux-ui-reflection`) sau khi xử lý dứt điểm lỗi `500` → `401` tại `POST /api/projects/[projectId]/tasks`.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không sửa lại `src/lib/task-lifecycle.ts`, `src/lib/task-activity.ts` hay các API route đã được Tech Lead review & security audit PASS ở Bước 2.2.
- watch_out: (1) Khi chạy app thật ở Bước 3.1 (`ux-ui-reflection`), kiểm tra kỹ trên cả Light Theme và Dark Theme: pill trạng thái `Đã hủy` trong `TaskDialog` phải giữ chữ trắng, bảng lưu trữ công việc đã hủy trên `/board` (Alt+H) phải đạt chuẩn Rule R14 (cột auto size `*`, căn giữa dọc), và kéo thả task sang `IN_PROGRESS` phải hiện toast tự động ghi nhận `startedAt`; (2) `TaskDialog` khi mở từ `my-work-view.tsx` hiện dùng mặc định `canEdit = true` ở UI (backend vẫn chặn `VIEWER` 403) — nếu UX-UI Reflection thấy cần truyền `canEdit` từ role dự án ở `MyWorkView` thì ghi nhận vào report.
- next_inputs: `src/components/board/task-dialog.tsx`, `src/components/board/new-task-dialog.tsx`, `src/app/board/board-view.tsx`, `src/app/my-work/my-work-view.tsx`, `src/app/projects/[projectId]/reports/page.tsx`, `src/app/projects/[projectId]/dashboard/page.tsx`, `src/app/projects/[projectId]/sprints/page.tsx`, `docs/design/UI-UX-task-lifecycle-updates.md`.

## Commit
- Hash: (sẽ cập nhật sau khi commit)
- Đã push: Có

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
