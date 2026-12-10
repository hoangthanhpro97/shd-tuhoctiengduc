# Runbook Kiểm thử Cô lập `0044` & Cắt chuyển `DATABASE_URL` Sang Quyền Tối thiểu

> [!CAUTION]
> **Nguyên tắc an toàn bắt buộc:**
> 1. KHÔNG chạy Migration `0044` lên `DATABASE_URL` vận hành trước khi Product Owner phê duyệt bộ bằng chứng `P2-DB-TEST` ([P2_DB_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_TEST_EVIDENCE.md)).
> 2. KHÔNG giữ quyền DB Owner (`neondb_owner` / `shd-tuhoctiengduc_owner` / `postgres`) trong `DATABASE_URL` runtime khi lên Production.
> 3. **Cảnh báo cắt chuyển `@shd/web`:** Không cắt chuyển `DATABASE_URL` của `@shd/web` từ Owner sang `shd_app` cho tới khi vá lỗi tồn lưu `0043` tại [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L117-L125) (khi `consentShdCareer = true`). `@shd/admin` (`shd_staff_api`) đã sẵn sàng cắt chuyển sau khi áp dụng `0044`.

---

## Phần A — Quy trình Kiểm thử `0044` Trên Docker DB Cô lập (`shd_test` tại `127.0.0.1:5432`)

Chi tiết đầy đủ nằm tại [TEST_ENVIRONMENT_SETUP.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/TEST_ENVIRONMENT_SETUP.md). Quy trình 1 lệnh khởi tạo & kiểm định chuẩn:

1. Đảm bảo Docker Desktop đang chạy và khởi tạo container:
   ```powershell
   docker compose up -d
   pnpm --filter @shd/db build
   node scripts/setup-test-db.mjs --reset --seed-baseline-8
   ```
2. Chạy trọn bộ kiểm định quyền, Rollback/Re-apply và Integration Tests (dùng kết nối trỏ `shd_test`, **không đụng `DATABASE_URL` Neon**):
   ```powershell
   $env:TEST_DATABASE_URL = "postgresql://shd_migrator:<SHD_MIGRATOR_PASSWORD>@127.0.0.1:5432/shd_test"
   node scripts/check-drift.mjs --test --require-0044
   node scripts/verify-p2-db-views.mjs --with-rollback-reapply
   ```
3. Chạy 2 DB Integration Tests (`database.integration.test.ts`):
   ```powershell
   $env:SHD_RUN_DB_INTEGRATION = "1"
   $env:TEST_DATABASE_URL = "postgresql://shd_migrator:<SHD_MIGRATOR_PASSWORD>@127.0.0.1:5432/shd_test"
   $env:DATABASE_URL = "postgresql://shd_app:<SHD_APP_PASSWORD>@127.0.0.1:5432/shd_test"
   pnpm exec vitest run packages/db/tests/integration/database.integration.test.ts
   ```
4. Chạy hồi quy E2E + Playwright với tài khoản `LOGIN` quyền tối thiểu thật (`shd_staff_api`, `shd_app`, `shd_worker`):
   ```powershell
   pnpm --filter @shd/admin build
   pnpm --filter @shd/web build
   node scripts/verify-p2-runtime-flows.mjs
   ```

---

## Phần B — Chuẩn bị Tài khoản `LOGIN` Quyền Tối thiểu Trên Neon / Staging

Trên `01-init-databases-and-roles.sh` (Docker), `shd_staff_api` có `LOGIN`, nhưng trên Neon DB hiện hữu (`migrate.mjs`), các role runtime được khởi tạo ở trạng thái `NOLOGIN`. Trước khi cắt chuyển, DBA/Owner tạo tài khoản `LOGIN` riêng kế thừa đúng quyền tối thiểu (tạo mật khẩu ngẫu nhiên 32 byte riêng cho mỗi môi trường Demo và Production):

```sql
CREATE ROLE shd_staff_runtime_login WITH LOGIN PASSWORD '<STRONG_32B_SECRET>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT;
GRANT shd_staff_api TO shd_staff_runtime_login;
GRANT CONNECT ON DATABASE "<target_db>" TO shd_staff_runtime_login;
GRANT USAGE ON SCHEMA public TO shd_staff_runtime_login;
```

*(Tương tự cho `shd_app_runtime_login` kế thừa `shd_app` và `shd_worker_runtime_login` kế thừa `shd_worker` — chỉ cắt chuyển `@shd/web` SAU khi sửa `lead-gate-service.ts:117-125`.)*

---

## Phần C — Phân tách Credential & Trình tự Cắt chuyển Tránh Gián đoạn

### 1. Phân tách Credential Theo Nhiệm vụ

| Thành phần | Biến môi trường | Role PostgreSQL mục tiêu | Quyền tối thiểu | Trạng thái sẵn sàng |
| :--- | :--- | :--- | :--- | :--- |
| CI / Migration / Drift Check | `MIGRATOR_DATABASE_URL` | Owner / `shd_migrator` | Chỉ chạy lúc deploy migration | Sẵn sàng |
| **`@shd/admin` Runtime** | `DATABASE_URL` | `shd_staff_runtime_login` (member `shd_staff_api`) | Đọc Security Barrier Views (`17` views) + RPC `SECURITY DEFINER`; **0 write 14 bảng bảo mật**, **0 `SELECT` bảng PII & 6 bảng nhạy cảm** | **Sẵn sàng sau khi chạy `0044`** |
| **`@shd/web` Runtime** | `DATABASE_URL` + `WORKER_DATABASE_URL` | `shd_app_runtime_login` (`shd_app`) + `shd_worker_runtime_login` (`shd_worker`) | RPC phòng thi/Lead Gate + `INSERT learning_events` + `crm_inbound_events` worker; **0 đọc `answer_keys`/`learners`** | **`BLOCKED` cần vá `lead-gate-service.ts:117-125` trước** |

### 2. Trình tự Cắt chuyển `@shd/admin` Khi Được Phê duyệt

1. **Bước 1 (Tiền điều kiện):** Product Owner ký duyệt `P2-DB-VIEWS` & `P2-DB-TEST` ([P2_DB_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_TEST_EVIDENCE.md)).
2. **Bước 2 (Áp dụng DDL `0044`):** Dùng `MIGRATOR_DATABASE_URL` (một lần duy nhất) chạy:
   - `node scripts/migrate.mjs`
   - `node scripts/verify-seed.mjs` (xác nhận `31/1678/1678`)
   - `node scripts/check-drift.mjs --require-0044` (xác nhận `17/17` views, `INV-34 PASS`, `INV-40 PASS`, `P2-DB-VIEWS PASS`)
3. **Bước 3 (Cập nhật Vercel Environment Variables cho `@shd/admin`):**
   - Đổi `DATABASE_URL` của project `@shd/admin` sang `shd_staff_runtime_login` (`?sslmode=verify-full`).
   - Không đặt `MIGRATOR_DATABASE_URL` trong Runtime Environment của app web/admin trên Vercel.
4. **Bước 4 (Redeploy & Smoke Check):** Trigger redeploy `@shd/admin`, kiểm tra `/api/healthz`, `/api/readyz`, `/api/v1/dashboard` (`5` vai trò), `/students/[id]`, `/leads`, `/exams`, `/lessons`, `/settings`.

### 3. Quy trình Rollback Khẩn cấp Nếu Có Sự cố

- **Tình huống A — Lỗi quyền `42501` trên route phụ:** Không quay lại Owner lâu dài; chẩn đoán bảng/view thiếu và tạo migration additive-only `0045_*.sql`, kiểm định lại trên Docker `shd_test`.
- **Tình huống B — Cần gỡ hoàn toàn `0044` khỏi DB:** Chạy nội dung [0044_p2_db_security_views.down.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0044_p2_db_security_views.down.sql) bằng `MIGRATOR_DATABASE_URL` (không xóa dữ liệu bảng gốc; đưa DB về đúng mốc `0043`).
