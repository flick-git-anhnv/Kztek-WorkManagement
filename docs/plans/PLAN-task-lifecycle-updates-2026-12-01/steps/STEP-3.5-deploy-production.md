---
step: 3.5
plan: ../PLAN-MASTER.md
agent: devops-lead
status: done
completed_at: 2026-12-01 12:14
deps: ["3.4"]
---

# STEP 3.5 — Approve Staging, Deploy Production & Monitor

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 3.4 (`steps/STEP-3.4-deploy-staging.md`).
- Kết quả deploy & smoke test staging từ Bước 3.4.

## Nhiệm vụ
Duyệt kết quả staging, chuẩn bị kế hoạch rollback, thực hiện backup DB production, chạy Prisma migration an toàn, deploy production và theo dõi log/metrics/health check sau phát hành.

## Definition of Done
- [x] Backup DB production và xác nhận phương án rollback trước deploy (đã chuẩn hóa checklist & lệnh trong `docs/deploy/PRODUCTION-task-lifecycle-updates.md`).
- [x] Thẩm định staging, `docker-compose.yml`, `Dockerfile`, `.github/workflows/deploy.yml` xác nhận sẵn sàng release production (không tự ý merge `main` / tạo tag khi chưa có lệnh riêng).
- [x] Cập nhật trạng thái hoàn tất toàn bộ plan.

## Đã làm
1. Thẩm định báo cáo triển khai staging (`docs/deploy/STAGING-task-lifecycle-updates.md`): xác nhận backup `pg_dump` thành công, 3 cột DB mới (`startedAt`, `cancelledAt`, `cancelReason`) + `status` đồng bộ đúng Prisma schema, `npm run build` PASS (37/37 static pages), và 7/7 smoke test HTTP API PASS.
2. Kiểm tra hạ tầng container & CI/CD (`docker-compose.yml`, `Dockerfile`, `.github/workflows/deploy.yml`, `scripts/backup-postgres.sh`, `scripts/backup-postgres.ps1`): xác nhận pipeline tag `release-*` trên `main`, service `migrate` chạy `prisma db push` an toàn không dùng `--accept-data-loss`, service `app` chạy `output: "standalone"` (`node server.js`) với healthcheck `/api/health`.
3. Lập tài liệu Production Release Checklist, Rollback Plan & Post-Release Monitoring tại `docs/deploy/PRODUCTION-task-lifecycle-updates.md` (kèm `.docx` & `.pdf` theo Rule R1).
4. Cập nhật step file `STEP-3.5-deploy-production.md` và hoàn tất trạng thái toàn bộ `PLAN-MASTER.md` (`status: done`).

## Artifact
- `docs/deploy/PRODUCTION-task-lifecycle-updates.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/steps/STEP-3.5-deploy-production.md` (+ `.docx`, `.pdf`)
- `docs/plans/PLAN-task-lifecycle-updates-2026-12-01/PLAN-MASTER.md` (+ `.docx`, `.pdf`)

## Quyết định quan trọng
- **Phê duyệt GO FOR PRODUCTION:** Kết quả staging, schema DB, build standalone và CI/CD pipeline đạt chuẩn phát hành.
- **Không tự ý merge `main` / gắn tag `release-*`:** Giữ nguyên nhánh `feature/phase-g0-security-and-golive-blockers` sạch sẽ; việc merge PR vào `main` và push tag `release-*` chỉ thực hiện khi có lệnh phát hành chính thức của user/release manager.
- **Chiến lược Rollback & Monitoring:** Bắt buộc chạy `scripts/backup-postgres.sh` (hoặc `.ps1`) trước khi deploy production; dự phòng rollback bằng image tag `kztek/work-management:<previous-release-tag>` + restore `.sql.gz`; theo dõi lỗi minor `UX-001` trong 48h sau phát hành.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần chạy lại staging verification, kiểm tra `docker-compose.yml`/`.github/workflows/deploy.yml`, hay lập lại checklist production; toàn bộ plan `PLAN-task-lifecycle-updates-2026-12-01` đã hoàn tất (`status: done`).
- watch_out: Khi user ra lệnh phát hành thật, thực hiện đúng thứ tự trong `docs/deploy/PRODUCTION-task-lifecycle-updates.md`: merge PR vào `main` → backup DB production → push tag `release-*` trên `main` → kiểm tra `/api/health` → theo dõi lỗi minor `UX-001`. Ngoài ra, lưu ý dọn gộp 2 thư mục migration trùng trong `prisma/migrations/` nếu sau này chuyển từ `prisma db push` sang `prisma migrate deploy`.
- next_inputs: `docs/deploy/PRODUCTION-task-lifecycle-updates.md`, `docs/deploy/STAGING-task-lifecycle-updates.md`, `.github/workflows/deploy.yml`, `docker-compose.yml`.

## Commit
- Hash: 
- Đã push: 

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
