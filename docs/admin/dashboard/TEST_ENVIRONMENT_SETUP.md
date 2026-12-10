# Hướng dẫn Dựng & Reset DB Kiểm thử Docker Cô lập (`shd_test`)

Tài liệu này giúp kỹ sư / trợ lý AI ở các Phase sau dựng lại, reset và kiểm định trên PostgreSQL 16 Docker cục bộ (`127.0.0.1:5432/shd_test`) chỉ với **1 lệnh**, bảo đảm **0% PII Production** và **tách ly tuyệt đối khỏi Neon `DATABASE_URL`**.

---

## 1. Điều kiện Tiền đề

1. **Docker Desktop** đang chạy (`docker info` trả về ServerVersion không lỗi).
2. File `.env` ở thư mục gốc có đầy đủ biến Docker & role password cục bộ (`POSTGRES_HOST=127.0.0.1`, `POSTGRES_PORT=5432`, `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD`, `SHD_MIGRATOR_PASSWORD`, `SHD_APP_PASSWORD`, `SHD_WORKER_PASSWORD`, `SHD_STAFF_API_PASSWORD`, `SHD_READONLY_PASSWORD`).
   - Nếu chưa có `.env`, chạy `pnpm setup:env` hoặc sao chép từ `.env.example` (lưu ý không ghi đè Neon `DATABASE_URL` nếu đang giữ cấu hình xem/đọc riêng).

---

## 2. Một Lệnh Dựng / Reset Sạch `shd_test`

```powershell
# 1. Đảm bảo container PostgreSQL 16 cục bộ đang chạy
docker compose up -d

# 2. Build gói @shd/db (cần cho seed-runner.js)
pnpm --filter @shd/db build

# 3. Reset sạch public schema trên shd_test, bootstrap 13 roles, migrate 0000->0044, seed 8 đề integration (298 câu), verify roles & drift
node scripts/setup-test-db.mjs --reset --seed-baseline-8
```

### Tùy chọn mở rộng của [setup-test-db.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/setup-test-db.mjs)

- **`--until=0043`**: Chỉ chạy migrations `0000`–`0043` để kiểm định trạng thái trước `0044`.
- **`--seed-baseline-8`** *(mặc định)*: Nạp đúng `8 exams / 298 questions / 298 answer keys` khớp 100% kỳ vọng của `packages/db/tests/integration/database.integration.test.ts`.
- **`--seed-all`**: Nạp trọn bộ `31 exams / 1678 questions / 1678 answer keys` giống môi trường staging/production (khi test quy mô đầy đủ ở Phase 2+).
- **`--reset`**: Xóa và tạo lại schema `public` trên **duy nhất `127.0.0.1:5432/shd_test`** (script từ chối chạy nếu `POSTGRES_HOST` không phải localhost hoặc `.env` `DATABASE_URL` trỏ vào `shd_test`).

---

## 3. Các Lệnh Kiểm định Tiếp theo trên `shd_test`

*(Gán `TEST_DATABASE_URL` trong biến môi trường phiên trỏ về `127.0.0.1:5432/shd_test` để ghi đè mọi cấu hình từ xa trong `.env`.)*

### A. Kiểm định Ma trận Quyền + Rollback/Re-apply `0044`
```powershell
$env:TEST_DATABASE_URL = "postgresql://shd_migrator:<SHD_MIGRATOR_PASSWORD>@127.0.0.1:5432/shd_test"
node scripts/verify-p2-db-views.mjs --with-rollback-reapply
```

### B. Chạy 2 DB Integration Tests (`database.integration.test.ts`)
> Lưu ý: `database.integration.test.ts` dùng `TEST_DATABASE_URL` kiểm `8/298/298` và dùng `DATABASE_URL` kiểm tra `shd_app` bị chặn `permission denied` khi đọc `answer_keys`. Vì vậy khi chạy test trên máy có Neon Owner trong `.env`, bắt buộc truyền đè `DATABASE_URL` bằng tài khoản `shd_app` trên `shd_test`:

```powershell
$env:SHD_RUN_DB_INTEGRATION = "1"
$env:TEST_DATABASE_URL = "postgresql://shd_migrator:<SHD_MIGRATOR_PASSWORD>@127.0.0.1:5432/shd_test"
$env:DATABASE_URL = "postgresql://shd_app:<SHD_APP_PASSWORD>@127.0.0.1:5432/shd_test"
pnpm exec vitest run packages/db/tests/integration/database.integration.test.ts
```

### C. Kiểm định E2E Runtime (`@shd/web` + `@shd/admin` + Playwright) bằng `LOGIN` Quyền Tối thiểu
```powershell
pnpm --filter @shd/admin build
pnpm --filter @shd/web build
node scripts/verify-p2-runtime-flows.mjs
```

---

## 4. Khắc phục Nhanh Khi Gặp Sự cố Docker

- Container chưa chạy: mở **Docker Desktop** → đợi `docker info` trả về bình thường → chạy lại `docker compose up -d`.
- Xung đột dữ liệu cũ trong volume `shd-tuhoctiengduc_pgdata`: chạy `node scripts/setup-test-db.mjs --reset --seed-baseline-8` (chỉ reset `shd_test`, không đụng `shd_tuhoctiengduc`). Chỉ chạy `pnpm db:reset` (`docker compose down -v && docker compose up -d`) nếu muốn xóa toàn bộ volume cục bộ để dựng trắng lại từ đầu.
