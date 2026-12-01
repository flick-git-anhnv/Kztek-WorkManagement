# Báo cáo Triển khai Staging & Smoke Test — Cập nhật Vòng đời Công việc (`CANCELLED` & `startedAt`)

- **Ngày thực hiện:** 2026-12-01 12:11 (+07:00)
- **Người thực hiện:** DevOps Engineer (L5) — Bước 3.4 (`WF-FEATURE`)
- **Môi trường:** Local Staging (Windows, PostgreSQL 17 `127.0.0.1:5432`, Database `WorkingManager`, Next.js 16.3.1 Production Server port `3000`)
- **Cơ sở tham chiếu:** `docs/qa/QA-REPORT-task-lifecycle-updates.md`, `docs/tech/TDD-task-lifecycle-updates.md`, `docker-compose.yml`, `.github/workflows/deploy.yml`

---

## 1. Sao lưu Cơ sở Dữ liệu trước Migration

- **Công cụ:** `scripts/backup-postgres.ps1` (`C:\Program Files\PostgreSQL\17\bin\pg_dump.exe`)
- **Kết quả:** Thành công
  - Tệp SQL gốc: `135.96 KB`
  - Tệp nén GZip: `backups/postgres/backup_WorkingManager_20261201_120816.sql.gz` (`29.48 KB`)
  - Dọn dẹp: Đã xóa 2 bản backup cũ quá hạn retention 14 ngày.

---

## 2. Kiểm tra & Đồng bộ Schema / Migration PostgreSQL

1. Kiểm tra `npx prisma migrate status`: phát hiện 2 migration file (`20261201_add_task_lifecycle_fields`, `20261201000000_add_task_lifecycle_fields`), đều dùng `ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS ...`.
2. Do hệ thống sử dụng `prisma db push` (theo `docker-compose.yml` service `migrate` và `package.json` script `setup`, bảng `_prisma_migrations` chưa khởi tạo nên `prisma migrate deploy` trả về `P3005`), đã xác minh trực tiếp schema PostgreSQL và đồng bộ an toàn bằng `npx prisma db push` + `npx prisma generate`.
3. **Kết quả kiểm tra cột trên bảng `"Task"` (`information_schema.columns`):**
   - `startedAt`: `timestamp without time zone`, `is_nullable = YES`
   - `cancelledAt`: `timestamp without time zone`, `is_nullable = YES`
   - `cancelReason`: `text`, `is_nullable = YES`
   - `status`: `text`, `is_nullable = NO`
4. `npx prisma db push`: `The database is already in sync with the Prisma schema.`
5. `npx prisma generate`: Generated Prisma Client `7.9.1` thành công.

---

## 3. Production Build & Smoke Test Thực tế

- **Build:** `npm run build` (`next build` Next.js 16.3.1 Turbopack) → **PASS** (Compiled in `22.8s`, 37/37 static pages generated).
- **Khởi động Production Server:** `npm run start` (`http://127.0.0.1:3000`) → Ready in `206ms`.
- **Kết quả Smoke Test HTTP API:**

| # | Kiểm tra | Kết quả | Chi tiết |
|---|----------|---------|----------|
| 1 | `GET /api/health` | **PASS (200)** | `{"status":"ok","db":"connected"}` |
| 2 | `POST /api/auth/login` | **PASS (200)** | Đăng nhập thành công tài khoản staging |
| 3 | `POST /api/projects/[id]/tasks` | **PASS (201)** | Tạo task `TODO`, `startedAt = null` |
| 4 | `PATCH /api/tasks/[id]` (`IN_PROGRESS`) | **PASS (200)** | Tự động điền `startedAt` (`2026-12-01T05:10:38.943Z`) |
| 5 | `PATCH /api/tasks/[id]` (`CANCELLED`, thiếu lý do) | **PASS (400)** | API từ chối đúng quy định bắt buộc `cancelReason` |
| 6 | `PATCH /api/tasks/[id]` (`CANCELLED` + `cancelReason`) | **PASS (200)** | Cập nhật `status = CANCELLED`, `cancelledAt` & `cancelReason` đầy đủ |
| 7 | `DELETE /api/tasks/[id]` (Cleanup) | **PASS (200)** | Đã dọn sạch dữ liệu test và tắt server nền |

---

## 4. Lưu ý bàn giao cho DevOps Lead (Bước 3.5 — Production)

1. **Rollback Plan:** Nếu có sự cố sau phát hành production, khôi phục DB từ bản backup `pg_dump` trước migrate và rollback container tag `kztek/work-management:<previous-release-tag>`.
2. **Lưu ý CI/CD & Migration Production:**
   - Trong `prisma/migrations/` hiện có 2 thư mục trùng nội dung (`20261201_add_task_lifecycle_fields` và `20261201000000_add_task_lifecycle_fields`); `docker-compose.yml` dùng `prisma db push` nên hoạt động bình thường, nhưng nếu sau này chuyển sang `prisma migrate deploy` cần baseline DB và gộp/dọn migration trùng.
   - `next.config.ts` dùng `output: "standalone"`, khi chạy container Docker dùng `node server.js` (tránh warning của `next start`).
3. **Theo dõi sau phát hành:** Theo dõi lỗi minor `UX-001` đã được QA Lead ghi nhận ở Bước 3.3.
