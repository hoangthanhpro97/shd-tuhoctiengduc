# Runbook Kiểm thử Cô lập `0044`–`0045` & Cắt chuyển `DATABASE_URL` Sang Quyền Tối thiểu

> [!CAUTION]
> **Nguyên tắc an toàn bắt buộc:**
> 1. KHÔNG chạy Migration `0044` và `0045` lên `DATABASE_URL` vận hành trước khi Product Owner phê duyệt trọn bộ bằng chứng `P2-DB-TEST` ([P2_DB_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_TEST_EVIDENCE.md)) và `P2-DB-HOTFIX` ([P2_DB_HOTFIX_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_HOTFIX_TEST_EVIDENCE.md)).
> 2. KHÔNG giữ quyền DB Owner (`neondb_owner` / `shd-tuhoctiengduc_owner` / `postgres`) trong `DATABASE_URL` runtime khi lên Production.
> 3. **Điều kiện cắt chuyển `@shd/web`:** Đã được giải phóng kỹ thuật trên Docker `shd_test` nhờ Hotfix 01 ([0045_p2_db_hotfixes.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0045_p2_db_hotfixes.sql) + [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L115-L132)); chỉ cắt chuyển `@shd/web` sang `shd_app` **SAU KHI** deploy commit chứa bản sửa `lead-gate-service.ts` và chạy cả `0044` + `0045` lên DB mục tiêu. `@shd/admin` (`shd_staff_api`) sẵn sàng cắt chuyển cùng đợt `0044`–`0045`.

---

## Phần A — Quy trình Kiểm thử `0044`–`0045` Trên Docker DB Cô lập (`shd_test` tại `127.0.0.1:5432`)

Chi tiết đầy đủ nằm tại [TEST_ENVIRONMENT_SETUP.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/TEST_ENVIRONMENT_SETUP.md). Quy trình 1 lệnh khởi tạo & kiểm định chuẩn:

1. Đảm bảo Docker Desktop đang chạy và khởi tạo container:
   ```powershell
   docker compose up -d
   pnpm --filter @shd/db build
   node scripts/setup-test-db.mjs --reset --seed-baseline-8
   ```
2. Chạy trọn bộ kiểm định quyền, Rollback/Re-apply (`0045` & `0044`) và Hotfix tests (dùng kết nối trỏ `shd_test`, **không đụng `DATABASE_URL` Neon**):
   ```powershell
   $env:TEST_DATABASE_URL = "postgresql://shd_migrator:<SHD_MIGRATOR_PASSWORD>@127.0.0.1:5432/shd_test"
   node scripts/check-drift.mjs --test --require-0044 --require-0045
   node scripts/verify-p2-hotfix.mjs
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

*(Tương tự cho `shd_app_runtime_login` kế thừa `shd_app` và `shd_worker_runtime_login` kế thừa `shd_worker` — chỉ cắt chuyển `@shd/web` SAU khi deploy bản sửa `lead-gate-service.ts#L115-L132` kèm Migration `0045`.)*

---

## Phần C — Phân tách Credential & Trình tự Cắt chuyển Tránh Gián đoạn

### 1. Phân tách Credential Theo Nhiệm vụ

| Thành phần | Biến môi trường | Role PostgreSQL mục tiêu | Quyền tối thiểu | Trạng thái sẵn sàng |
| :--- | :--- | :--- | :--- | :--- |
| CI / Migration / Drift Check | `MIGRATOR_DATABASE_URL` | Owner / `shd_migrator` | Chỉ chạy lúc deploy migration | Sẵn sàng |
| **`@shd/admin` Runtime** | `DATABASE_URL` | `shd_staff_runtime_login` (member `shd_staff_api`) | Đọc Security Barrier Views (`17` views) + RPC `SECURITY DEFINER`; **0 write 14 bảng bảo mật**, **0 `SELECT` bảng PII & 6 bảng nhạy cảm** | **Sẵn sàng sau khi chạy `0044`–`0045`** |
| **`@shd/web` Runtime** | `DATABASE_URL` + `WORKER_DATABASE_URL` | `shd_app_runtime_login` (`shd_app`) + `shd_worker_runtime_login` (`shd_worker`) | RPC phòng thi/Lead Gate/Career Consent + `INSERT learning_events` + `crm_inbound_events` worker; **0 đọc `answer_keys`/`learners`/`guardians`** | **Sẵn sàng trên `shd_test` sau `0045` + `lead-gate-service.ts` mới; chờ PO duyệt deploy & migrate** |

### 2. Trình tự Cắt chuyển `@shd/admin` & `@shd/web` Khi Được Phê duyệt

1. **Bước 1 (Tiền điều kiện):** Product Owner ký duyệt `P2-DB-VIEWS` (`0044`) + `P2-DB-HOTFIX` (`0045`) ([P2_DB_HOTFIX_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_HOTFIX_TEST_EVIDENCE.md)) và commit/push cả mã ứng dụng mới (`lead-gate-service.ts`).
2. **Bước 2 (Áp dụng DDL `0044`–`0045`):** Dùng `MIGRATOR_DATABASE_URL` (một lần duy nhất) chạy:
   - `node scripts/migrate.mjs`
   - `node scripts/verify-seed.mjs` (xác nhận `31/1678/1678`)
   - `node scripts/check-drift.mjs --require-0044 --require-0045` (xác nhận `17/17` views, `shd_analytics_owner` `CREATE=false`, `INV-34 PASS`, `INV-40 PASS`, `P2-DB-HOTFIX PASS`)
3. **Bước 3 (Cập nhật Vercel Environment Variables):**
   - Đổi `DATABASE_URL` của `@shd/admin` sang `shd_staff_runtime_login` (`?sslmode=verify-full`).
   - Đổi `DATABASE_URL` của `@shd/web` sang `shd_app_runtime_login` (và `WORKER_DATABASE_URL` sang `shd_worker_runtime_login` nếu tách worker).
   - Không đặt `MIGRATOR_DATABASE_URL` trong Runtime Environment của app web/admin trên Vercel.
4. **Bước 4 (Redeploy & Smoke Check):** Trigger redeploy `@shd/admin` + `@shd/web`, kiểm tra `/api/healthz`, `/api/readyz`, `/api/v1/dashboard` (`5` vai trò), `/students/[id]`, `/leads`, và luồng thi + Career Consent (`consentShdCareer=true`).

### 3. Quy trình Rollback Khẩn cấp Nếu Có Sự cố

- **Tình huống A — Lỗi quyền `42501` trên route phụ:** Không quay lại Owner lâu dài; chẩn đoán bảng/view/RPC thiếu và tạo migration additive-only `0046_*.sql`, kiểm định lại trên Docker `shd_test`.
- **Tình huống B — Cần gỡ hoàn toàn `0045` / `0044` khỏi DB:** Chạy theo đúng thứ tự ngược [0045_p2_db_hotfixes.down.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0045_p2_db_hotfixes.down.sql) (khôi phục `CREATE` cho `shd_analytics_owner` và hạ về `0044`) rồi mới chạy [0044_p2_db_security_views.down.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0044_p2_db_security_views.down.sql) (về đúng mốc `0043`) bằng `MIGRATOR_DATABASE_URL`. Không xóa dữ liệu bảng gốc.
