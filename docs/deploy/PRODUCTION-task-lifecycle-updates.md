# Kế hoạch Phát hành Production, Rollback & Giám sát Sau Phát hành — Cập nhật Vòng đời Công việc (`CANCELLED` & `startedAt`)

- **Ngày lập:** 2026-12-01
- **Người phê duyệt:** DevOps Lead (L3) — Bước 3.5 (`WF-FEATURE`)
- **Trạng thái thẩm định Staging:** **APPROVED (GO FOR PRODUCTION)**
- **Nhánh nguồn hiện tại:** `feature/phase-g0-security-and-golive-blockers` *(giữ nguyên sạch sẽ; chỉ merge vào `main` và gắn tag `release-*` khi có lệnh phát hành chính thức)*
- **Cơ sở tham chiếu:**
  - Báo cáo Staging & Smoke Test: `docs/deploy/STAGING-task-lifecycle-updates.md`
  - Cấu hình Container: `docker-compose.yml`, `Dockerfile`
  - CI/CD Pipeline: `.github/workflows/deploy.yml`
  - Script Backup DB: `scripts/backup-postgres.sh`, `scripts/backup-postgres.ps1`

---

## 1. Kết quả Thẩm định Staging & Hạ tầng CI/CD

### 1.1. Thẩm định Báo cáo Staging (`docs/deploy/STAGING-task-lifecycle-updates.md`)
- **Backup trước migration:** Đã xác nhận backup thành công bằng `scripts/backup-postgres.ps1` (`backups/postgres/backup_WorkingManager_20261201_120816.sql.gz`, `29.48 KB`).
- **Schema & Prisma Client:** Đã xác nhận 3 cột mới trên bảng `"Task"` (`startedAt`, `cancelledAt`, `cancelReason`, đều nullable) và cột `status` (`NOT NULL`) đồng bộ khớp với `prisma/schema.prisma`; Prisma Client `7.9.1` generate thành công.
- **Production Build:** `npm run build` (Next.js 16.3.1 Turbopack) **PASS** (`22.8s`, 37/37 static pages).
- **Smoke Test HTTP API:** **7/7 PASS** (`GET /api/health` 200, đăng nhập, tạo task `TODO`, auto-fill `startedAt` khi chuyển `IN_PROGRESS`, chặn `CANCELLED` khi thiếu `cancelReason` trả về 400, cập nhật `CANCELLED` + `cancelReason` + `cancelledAt` trả về 200, cleanup dữ liệu test).

### 1.2. Thẩm định `docker-compose.yml` & `Dockerfile`
- **Service `db`:** `postgres:17-alpine`, chỉ bind loopback `127.0.0.1:${POSTGRES_PORT:-5432}:5432`, có healthcheck `pg_isready`.
- **Service `migrate`:** Chạy `npx prisma db push && npx tsx prisma/seed.ts` (KHÔNG dùng `--accept-data-loss`, tự động dừng nếu schema có nguy cơ mất dữ liệu).
- **Service `app`:** Image runner `output: "standalone"` khởi chạy bằng `node server.js`, `depends_on` `db` (healthy) và `migrate` (completed_successfully), healthcheck định kỳ mỗi 15s qua `http://localhost:3000/api/health`, mount volume bền vững `uploads-data` và `app-data`.

### 1.3. Thẩm định `.github/workflows/deploy.yml`
- Pipeline production kích hoạt khi push tag `release-*` trên commit thuộc nhánh `main` (`verify-main` kiểm tra `git merge-base --is-ancestor "$GITHUB_SHA" origin/main`).
- `concurrency` cho production đặt `cancel-in-progress: false` để tránh cắt ngang quá trình deploy.
- Job `build-and-deploy` chạy `npm ci`, `npm run lint`, build & push cặp image `:stable` và image gắn git tag `:<GITHUB_REF_NAME>` để phục vụ rollback, sau đó gọi `PROD_WEBHOOK_URL` kèm `PROD_WEBHOOK_TOKEN`.

### 1.4. Lưu ý kỹ thuật trước khi Deploy Production
- **Thư mục `prisma/migrations/`:** Hiện có 2 thư mục migration trùng nội dung (`20261201_add_task_lifecycle_fields` và `20261201000000_add_task_lifecycle_fields`), đều dùng `ADD COLUMN IF NOT EXISTS`. Do `docker-compose.yml` chạy `prisma db push`, việc deploy production không bị ảnh hưởng; cần dọn gộp và baseline `_prisma_migrations` nếu sau này chuyển sang `prisma migrate deploy`.
- **Lỗi minor đã biết:** Tiếp tục theo dõi `UX-001` đã được QA Lead ghi nhận ở Bước 3.3.

---

## 2. Production Release Checklist

### 2.1. Pre-Release (Bắt buộc hoàn thành trước khi kích hoạt tag)
- [ ] **Merge code vào `main`:** Tạo PR từ nhánh `feature/phase-g0-security-and-golive-blockers` vào `main`, đảm bảo CI/review hợp lệ và commit release nằm trên `origin/main`.
- [ ] **Xác nhận cấu hình `.env` trên server Production:**
  - `IMAGE_TAG=stable`
  - `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL` đầy đủ và hợp lệ.
- [ ] **Ghi nhận tag Docker bản hiện tại để dự phòng Rollback:**
  - Ghi lại tag `release-*` đang chạy ổn định trước đó (`<PREVIOUS_RELEASE_TAG>`).
- [ ] **Sao lưu CSDL Production (BẮT BUỘC):** Xác nhận file `backups/postgres/backup_<DB>_<TIMESTAMP>.sql.gz` tồn tại và dung lượng `> 0 bytes` sau khi chạy lệnh tương ứng:

Trên Linux server (Docker):

```bash
./scripts/backup-postgres.sh
```

Hoặc trên Windows server:

```powershell
.\scripts\backup-postgres.ps1
```

### 2.2. Thực thi Deploy Production
- [ ] **Tạo và push tag release trên `main`:**

```bash
git checkout main
git pull origin main
git tag release-2026.12.01
git push origin release-2026.12.01
```
- [ ] **Theo dõi GitHub Actions (`.github/workflows/deploy.yml`):**
  - Job `verify-main` PASS (`environment=production`, `channel_tag=stable`).
  - Job `build-and-deploy` PASS: lint, build & push `kztek/work-management:stable`, `kztek/work-management-migrate:stable`, `kztek/work-management:release-2026.12.01`, `kztek/work-management-migrate:release-2026.12.01`, và trigger `PROD_WEBHOOK_URL` thành công (HTTP 2xx).
- [ ] **Kiểm tra trên server Production (nếu pull/up thủ công hoặc xác nhận sau webhook):**
  - Service `migrate` kết thúc với exit code `0` (`prisma db push` hoàn tất).
  - Container `kztek-work-management` chuyển trạng thái `healthy`.

### 2.3. Smoke Check Sau Deploy Production
- [ ] `GET /api/health` trả về HTTP `200` với `{"status":"ok","db":"connected"}`.
- [ ] Kiểm tra 3 cột mới trên DB production (`startedAt`, `cancelledAt`, `cancelReason`) tồn tại trên bảng `"Task"`.
- [ ] Kiểm tra nhanh trên giao diện Production:
  - Mở 1 task → trường `Ngày bắt đầu thực hiện` hiển thị đúng, có thể chỉnh sửa thủ công.
  - Chuyển task thử nghiệm sang `Đang thực hiện` (`IN_PROGRESS`) khi chưa có `startedAt` → tự động điền thời điểm hiện tại; không ghi đè nếu đã có giá trị.
  - Chuyển task thử nghiệm sang `Hủy` (`CANCELLED`) → bắt buộc nhập lý do hủy; Kanban Board mặc định ẩn task đã hủy và hiển thị khi bật bộ lọc.
  - Xóa/dọn dữ liệu thử nghiệm nếu có.

---

## 3. Kế hoạch Rollback (Khi phát hiện sự cố SEV1/SEV2)

Nếu sau khi phát hành xuất hiện lỗi nghiêm trọng (container crash loop, `/api/health` fail, lỗi dữ liệu vòng đời task hoặc KPI/Overdue sai lệch nghiêm trọng):

### Bước 1: Dừng container ứng dụng & rollback Docker image
```bash
# Đặt IMAGE_TAG về tag ổn định trước đó (ví dụ: release-2026.11.25)
export IMAGE_TAG=<PREVIOUS_RELEASE_TAG>
docker compose pull app migrate
docker compose stop app
```

### Bước 2: Khôi phục CSDL Production từ bản backup trước deploy
```bash
# Giải nén và nạp lại bản backup vừa tạo ở Bước 2.1
gunzip -c backups/postgres/backup_<DB>_<TIMESTAMP>.sql.gz | \
  docker exec -i kztek-work-management-db psql -U "${POSTGRES_USER:-kztek}" -d "${POSTGRES_DB:-WorkingManager}"
```
*(Lưu ý: 3 cột mới `startedAt`, `cancelledAt`, `cancelReason` đều nullable; nếu ứng dụng cũ chạy tương thích ngược và chưa cần hạ schema, có thể cân nhắc chỉ rollback container trước, chỉ restore DB nếu có sai lệch dữ liệu).*

### Bước 3: Khởi động lại phiên bản ổn định & xác nhận
```bash
IMAGE_TAG=<PREVIOUS_RELEASE_TAG> docker compose up -d
curl -sf http://localhost:3000/api/health
```
- Nếu SEV1/SEV2 xảy ra: kích hoạt quy trình `WF-INCIDENT` (page Engineering Manager + CTO ngay, viết post-mortem trong 48h).

---

## 4. Giám sát Sau Phát hành (Post-Release Monitoring)

| Hạng mục theo dõi | Công cụ / Lệnh | Tần suất / Thời lượng | Ngưỡng cảnh báo |
|---|---|---|---|
| Container Health | `docker ps` / `GET /api/health` | Liên tục 24h đầu (healthcheck 15s/lần) | Trạng thái `unhealthy` hoặc HTTP != 200 |
| App Logs (`kztek-work-management`) | `docker logs -f --tail 200 kztek-work-management` | Kiểm tra tại T+15m, T+1h, T+4h, T+24h | Xuất hiện `500`, `PrismaClientKnownRequestError`, `ECONNREFUSED` |
| DB Logs (`kztek-work-management-db`) | `docker logs --tail 200 kztek-work-management-db` | Kiểm tra tại T+15m, T+1h, T+24h | Deadlock, connection pool exhaustion, lỗi query |
| Luồng nghiệp vụ mới | Theo dõi phản hồi người dùng & lỗi `UX-001` | 48h đầu sau release | Lỗi validation `cancelReason`, sai lệch KPI/Overdue, ghi đè `startedAt` |

- **Ký duyệt sẵn sàng Production:** DevOps Lead (L3) — 2026-12-01.
