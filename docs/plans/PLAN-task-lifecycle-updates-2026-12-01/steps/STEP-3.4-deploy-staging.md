---
step: 3.4
plan: ../PLAN-MASTER.md
agent: devops-engineer
status: done
completed_at: 2026-12-01 12:11
deps: ["3.3"]
---

# STEP 3.4 — Deploy Staging & Smoke Test

## Input nhận
- Đọc `../PLAN-MASTER.md` và Handoff Payload của Bước 3.3 (`steps/STEP-3.3-qa-signoff.md`).
- QA Sign-off từ Bước 3.3 và hướng dẫn migration DB trong TDD.

## Nhiệm vụ
Thực hiện backup DB staging, chạy Prisma migration, build & deploy ứng dụng lên môi trường staging và chạy smoke test (kiểm tra `/api/health`, migration schema cột/enum mới, luồng task trạng thái `CANCELLED` và `startDate`/`startedAt`).

## Definition of Done
- [x] Backup DB staging hoàn tất trước khi migrate.
- [x] Migration PostgreSQL và deploy staging thành công, `/api/health` trả về healthy.
- [x] Smoke test trên staging PASS hoàn toàn.

## Đã làm
1. Chạy backup PostgreSQL 17 (`WorkingManager`) qua `scripts/backup-postgres.ps1` (`pg_dump.exe`) → tạo `backups/postgres/backup_WorkingManager_20261201_120816.sql.gz` (29.48 KB; SQL gốc 135.96 KB).
2. Kiểm tra schema PostgreSQL & Prisma: xác nhận bảng `"Task"` đã có đủ 3 cột mới (`startedAt`, `cancelledAt`, `cancelReason`) và `status`; chạy `npx prisma db push` (`already in sync`) + `npx prisma generate` (Prisma Client 7.9.1).
3. Chạy `npm run build` (`next build` Next.js 16.3.1 Turbopack) thành công (37/37 static pages).
4. Khởi động staging production server (`npm run start` trên port `3000`) và chạy smoke test HTTP API:
   - `GET /api/health` → `200` (`{"status":"ok","db":"connected"}`).
   - Luồng `TODO` → `IN_PROGRESS` tự động điền `startedAt`.
   - Luồng `CANCELLED` thiếu `cancelReason` bị chặn `400`; có `cancelReason` thành công `200` với `cancelledAt` và `cancelReason`.
   - Đã dọn sạch dữ liệu test (`DELETE /api/tasks/[id]`) và tắt server nền.
5. Tạo báo cáo triển khai staging tại `docs/deploy/STAGING-task-lifecycle-updates.md` (+ xuất DOCX/PDF theo R1).

## Artifact
- `docs/deploy/STAGING-task-lifecycle-updates.md` (+ `.docx` / `.pdf`)
- `backups/postgres/backup_WorkingManager_20261201_120816.sql.gz` (local backup, không commit theo `.gitignore`)

## Quyết định quan trọng
- Dự án sử dụng `prisma db push` (theo `docker-compose.yml` service `migrate` và `package.json`), bảng `_prisma_migrations` chưa khởi tạo nên `prisma migrate deploy` báo `P3005`; đã dùng `npx prisma db push` + kiểm tra trực tiếp `information_schema.columns` để đảm bảo đồng bộ an toàn không mất dữ liệu.

## Handoff Payload — bước sau đọc phần này (chỉ phần này, không cần đọc "Đã làm")
- do_not_redo: Không cần chạy lại backup staging, `npm run build`, hay smoke test HTTP API cho staging; toàn bộ kiểm tra `/api/health`, 3 cột DB (`startedAt`, `cancelledAt`, `cancelReason`) và luồng `CANCELLED`/`startedAt` đã PASS trên môi trường staging.
- watch_out: Production sử dụng `docker-compose.yml` (`prisma db push` + `output: "standalone"` qua `node server.js` trong container) và `.github/workflows/deploy.yml` (tag `release-*` trên `main`); bắt buộc chạy backup DB production trước khi deploy, chuẩn bị rollback tag Docker, và tiếp tục theo dõi lỗi minor `UX-001` sau phát hành.
- next_inputs: `docs/deploy/STAGING-task-lifecycle-updates.md`, `docker-compose.yml`, `.github/workflows/deploy.yml`, `scripts/backup-postgres.ps1`, `scripts/backup-postgres.sh`.

## Commit
- Hash: 
- Đã push: 

---
**Status icons:** ⬜ Todo | 🔄 In Progress | ✅ Done | 🛑 Blocked | ⏭️ Skipped
