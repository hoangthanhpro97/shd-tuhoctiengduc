# SHD ADMIN — SECURITY, ENVIRONMENT ISOLATION & DEPENDENCY AUDIT (`QH-02`)

> **Phạm vi Work Package:** `QH-02` (`Q06`, `Q07`, `Q08`, `Q09`) — Security & Environment Hardening  
> **Trạng thái nghiệm thu:** Đã hoàn tất thực thi và kiểm chứng kỹ thuật trước commit/push (`NO G2B PASS` / `NO Production Ready` cho đến khi hoàn tất các hạng mục ngoại vi ở R2 như Zalo ZNS thật, Google OAuth Prod, One Center CRM webhook thật và `WP12 --strict-sec06`).  
> **Baseline Migration DB:** `0043_db_least_privilege_inv40.sql` (`52/52` bảng, `11/11` views, **`INV-34` PASS**, **`INV-40` PASS**).

---

## 1. `Q06` — Trạng thái GitHub Repository (`Private`) & Quy trình Xoay Secret

- **Trạng thái kho lưu trữ:** Kho `hoangthanhpro97/shd-tuhoctiengduc` đã được Product Owner chuyển sang chế độ **Private** từ mốc `R01` (trước khi đẩy nhánh `main`).
- **Kiểm soát bí mật & Đáp án trong Repo:**
  - `pnpm check:secrets` ([scripts/check-secrets.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-secrets.mjs)) chạy trên CI & cục bộ quét toàn bộ file tracked để chặn connection string có mật khẩu, khóa AES/HMAC, Private Key hoặc rò rỉ `serverGradingKeys` vào bundle public.
  - Theo lưu ý từ [BASELINE_AUDIT_MANIFEST.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/BASELINE_AUDIT_MANIFEST.md), `content/exams/*.json` nằm trong khu vực server/build tracing và **không nằm trong `apps/web/public/`** (`0` file `.env` thật được track).
- **Hướng dẫn Kiểm tra Lịch sử Git & Xoay Secret (nếu kho từng ở chế độ Public trước `R01`):**
  1. Kiểm tra toàn bộ git history trước khi nâng cấp lên Production thật để bảo đảm không có biến bí mật nào từng được commit trước đây (chạy công cụ quét history như `gitleaks detect` / `git log --all -S` trên môi trường nội bộ).
  2. **Bắt buộc cấp mới toàn bộ bí mật cho Production** (không dùng lại bất kỳ secret/pepper nào từng dùng trên máy local hoặc branch Preview/Demo): `ADMIN_SESSION_SECRET`, `PII_ENCRYPTION_KEY`, `PHONE_HASH_PEPPER`, `OTP_HASH_PEPPER`, `VISITOR_TOKEN_PEPPER`, mật khẩu các role DB và key R2/OAuth/ZNS.
  3. Tại R2/dài hạn trước Go-Live thương mại chính thức, khuyến nghị tách kho học liệu gốc chứa đáp án hoặc chỉ đồng bộ từ database xuất bản của `@shd/admin`.

---

## 2. `Q07` — Cô lập Môi trường `Investment Demo` vs `Production` & Session Secret

Đã chuẩn hóa tại [apps/admin/lib/server/env.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/env.ts), [session-token.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/session-token.ts), [apps/web/lib/server/env.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/env.ts), [session.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/session.ts), [phone-envelope.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/src/phone-envelope.ts) và [.env.example](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/.env.example):

### 2.1. Các thay đổi khóa chặt (Before vs After)

| Quy tắc | Before (`b487356`) | After (`QH-02`) |
| --- | --- | --- |
| **Nguồn `ADMIN_SESSION_SECRET`** | Fallback lấy nhầm `VISITOR_TOKEN_PEPPER` hoặc `PHONE_HASH_PEPPER` nếu thiếu | **Đọc duy nhất `ADMIN_SESSION_SECRET`**; tuyệt đối **0 fallback** sang `PII_ENCRYPTION_KEY`, `DATABASE_URL`, `VISITOR_TOKEN_PEPPER` hay `PHONE_HASH_PEPPER` |
| **Độ dài khóa ở Production** | Tối thiểu `16` ký tự | Bắt buộc **`>= 32` ký tự** và cấm các chuỗi dev mặc định (`shd-admin-dev-key`, ...) |
| **Suy diễn `Demo` khi `NODE_ENV=production`** | Nếu thiếu `SHD_RUNTIME_STAGE=demo` mà bật `ALLOW_ADMIN_DEMO_LOGIN=true`, hệ thống **tự suy diễn sang `demo`** | **Fail-closed:** Khi `NODE_ENV=production` và `SHD_RUNTIME_STAGE !== 'demo'`, luôn chạy chuẩn Production; bật demo flag hoặc đặt `development`/`test`/stage lạ đều **ném lỗi `DEMO_MISCONFIGURED_IN_PRODUCTION` / `INVALID_RUNTIME_STAGE`** |
| **Khóa `VISITOR_TOKEN_PEPPER` (`@shd/web`)** | Có thể fallback sang `PHONE_HASH_PEPPER` / `'development-only-visitor-pepper'` | Bắt buộc khóa riêng `>= 32` ký tự khi `SHD_RUNTIME_STAGE=production` (hoặc `NODE_ENV=production` không phải `demo`), cấm chuỗi fallback |
| **Context PII (`phone-envelope.ts`, `seed-staff-users.mjs`)** | Tắt strict Prod nếu `ALLOW_ADMIN_DEMO_LOGIN=true` mà không cần `SHD_RUNTIME_STAGE=demo` | Khi `NODE_ENV=production` và `SHD_RUNTIME_STAGE !== 'demo'`, luôn giữ strict fail-closed |

### 2.2. Bảng Cấu hình Bắt buộc Hai Môi trường

| Biến môi trường | `Investment Demo` (Preview / UAT) | `Production` (Dữ liệu thật) |
| --- | --- | --- |
| `NODE_ENV` | `production` (khi chạy `next start` / Vercel Preview) | `production` |
| `SHD_RUNTIME_STAGE` | `demo` | `production` |
| `SHD_DEMO_MODE` | `true` | `false` (cấm `true`) |
| `ALLOW_ADMIN_DEMO_LOGIN` | `true` *(hoặc `false` khi test đăng nhập nhân sự)* | `false` (cấm `true`) |
| `DATABASE_URL` | Neon Branch / DB Demo riêng biệt (không chứa PII thật) | Production PostgreSQL với role hạn quyền (`shd_app` / `shd_staff_api`), tách biệt DB Demo |
| `ADMIN_SESSION_SECRET` | Chuỗi riêng cho Demo (`>= 32` ký tự khuyến nghị; `< 16` hiện cảnh báo UI) | **Bắt buộc** chuỗi riêng `>= 32` ký tự (khác hoàn toàn các secret khác) |
| `PII_ENCRYPTION_KEY`, `PHONE_HASH_PEPPER`, `VISITOR_TOKEN_PEPPER` | Chuỗi Demo riêng biệt | **Bắt buộc** mỗi biến một khóa `>= 32` ký tự riêng biệt |
| `ALLOW_LOCAL_FALLBACK` | Không đặt (`false`) | `false` / không đặt (bị chặn bởi `SEC-05`) |

---

## 3. `Q08` — Xử lý `INV-40` & Database Least Privilege (`Migration 0043`)

### 3.1. Nguyên nhân gốc & Giải pháp Kiến trúc
- **Before:** Migration `0032` cấp `GRANT SELECT ON leads, learners, lead_signals, crm_links TO shd_staff_api, shd_readonly;`, làm `node scripts/check-drift.mjs` báo thất bại ở `INV-40` (`shd_staff_api` đọc trực tiếp bảng PII gốc `learners`), đồng thời các truy vấn `listAdminStudents`, `getStudentDetail`, `queryLiveLeads` truyền cột `phone_encrypted` / đọc trực tiếp từ `learners`.
- **After (`packages/db/drizzle/0043_db_least_privilege_inv40.sql`):**
  1. Tạo Security Barrier View **`v_staff_learners`** (`WITH (security_barrier = true)`, `OWNER TO shd_auth_admin`, `GRANT SELECT` chỉ cấp cho `shd_staff_api`):
     - Giữ đầy đủ cột nghiệp vụ của `QH-01` (`id`, `full_name_masked`, `email_masked`, `full_name` & `email` trả `NULL` khi `anonymized_at IS NOT NULL`, `age_group`, `is_under_18`, `phone_verified_at`, `created_at`, `anonymized_at`, `learning_goal_code`, `target_level_code`, `academic_notes`, `goal_updated_at`, `goal_updated_by`).
     - Tách sẵn **`phone_masked`** ngay trong PostgreSQL, **tuyệt đối loại bỏ `phone_hash` và ciphertext `phone_encrypted` khỏi mọi truy vấn danh sách/hồ sơ**.
  2. Tạo hàm `SECURITY DEFINER` **`get_lead_phone_envelope_for_reveal(p_lead_id uuid)`** (`OWNER TO shd_auth_admin`, chỉ cấp `EXECUTE` cho `shd_staff_api`): chỉ được gọi từ `POST /api/v1/leads/[id]/reveal-phone` sau khi qua RBAC (`leads:reveal_phone`), rate limit (`10` lần / `5` phút) và audit log (`VIEW_LEAD_PHONE`).
  3. Chuyển [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts) sang `v_masked_learners`, chuyển [students-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/students-service.ts) & [leads-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/leads-service.ts) sang `v_staff_learners` & RPC mới.
  4. Thu hồi toàn bộ quyền đọc/ghi trực tiếp trên `learners` và `guardians`:
     - `REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners", "guardians" FROM PUBLIC, shd_staff_api, shd_readonly, shd_worker, shd_app;`

### 3.2. Kết quả Kiểm định Thực tế trên Live Neon DB
- **`node scripts/check-drift.mjs`:** **EXIT 0 PASS** (`52/52` bảng, `11/11` views, **`INV-34` PASS**, **`INV-40` PASS**, `INV-01` cô lập `answer_keys` khỏi `shd_app`/`shd_worker`/`shd_readonly`).
  *(Ghi chú tồn đọng theo kế hoạch R2: `WP12 / --strict-sec06` còn theo dõi tách `SELECT ON answer_keys` khỏi `shd_staff_api` cho nhánh Admin CMS `0031`).*
- **Kiểm thử quyền role thực tế bằng `BEGIN; SET LOCAL ROLE ... ROLLBACK;` trên Neon DB:**
  - Với `shd_staff_api`: `SELECT FROM learners` -> **`42501 permission denied`**; `SELECT FROM guardians` -> **`42501 permission denied`**; `UPDATE leads` / `DELETE consents` -> **`42501 permission denied`** (`INV-34`); truy vấn `v_staff_learners`, `v_masked_learners`, `v_masked_consents`, `v_masked_guardians` & RPC `get_lead_phone_envelope_for_reveal` -> **PASS**.
  - Với `shd_app`: bị chặn `42501` trên `learners`, `guardians`, `v_staff_learners`, `answer_keys`, `get_lead_phone_envelope_for_reveal`; đọc được `v_masked_learners`.

### 3.3. Runbook Kết nối PostgreSQL cho Môi trường Production (Bắt buộc)
1. Trên Neon Console hoặc PostgreSQL VPS Việt Nam: tạo/bật đăng nhập riêng cho các role runtime (`shd_app` cho Web học viên, `shd_staff_api` cho Admin Portal, `shd_worker` cho CRM Worker, `shd_readonly` cho BI đọc).
2. **`DATABASE_URL` ở Production TUYỆT ĐỐI KHÔNG dùng tài khoản Owner (`shd-tuhoctiengduc_owner`) hay superuser `postgres`:**
   - `@shd/web`: dùng `DATABASE_URL` kết nối bằng role `shd_app`.
   - `@shd/admin`: dùng `DATABASE_URL` kết nối bằng role `shd_staff_api`.
   - `apps/worker`: dùng `WORKER_DATABASE_URL` kết nối bằng role `shd_worker`.
   - Chỉ giữ tài khoản `shd_migrator` / Owner ở bước deploy chạy `node scripts/migrate.mjs`, sau đó đóng.
3. Ngay sau khi đổi connection string Production, chạy `SELECT current_user;` kiểm chứng khác owner và kiểm chứng thử `SELECT * FROM learners LIMIT 1;` trả `42501 permission denied`.

---

## 4. `Q09` — Phân loại & Xử lý `27` Cảnh báo `pnpm audit`

### 4.1. Tổng hợp Before vs After

| Phạm vi Kiểm toán | Before (`3fedfb7`) | After (`QH-02`) | Trạng thái |
| --- | --- | --- | --- |
| **Production Runtime (`pnpm audit --prod`)** | **5 advisories** (`0 Critical`, `3 High`, `2 Moderate`, `0 Low`) | **0 advisories (`0` Critical, `0` High, `0` Moderate, `0` Low)** | **CLEAN PASS (Exit 0)** |
| **Toàn Workspace gồm Dev/Lint/Test (`pnpm audit`)** | **27 counts / 25 advisories** (`4 Critical`, `6 High`, `16 Moderate`, `1 Low`) | **19 counts / 17 dev-only advisories** (`3 Critical`, `1 High`, `14 Moderate`, `1 Low`) | Giảm **8** lỗ hổng (`-1 Critical`, `-5 High`, `-2 Moderate`) |

### 4.2. Chi tiết Xử lý Nhóm A (Production Runtime) & Nhóm B (Dev / Build / Test)

| Nhóm | Package & CVE | Mức độ | Xử lý trong `QH-02` |
| --- | --- | --- | --- |
| **A — Prod Runtime** | `drizzle-orm` `0.38.3` (`CVE-2026-39356` — SQL identifier escaping) | **High** | **Đã khắc phục triệt để:** Nâng `packages/db/package.json` lên **`drizzle-orm@^0.45.2`** (khớp bản vá `>=0.45.2`). Đã pass `tsc`, `@shd/db` build, `vitest` và `next build` |
| **A — Prod Runtime** | `postcss` `8.4.31` (pulled bởi `next@15.5.29`: `CVE-2026-41305`, `CVE-2026-45623`, `CVE-2026-69153`, `CVE-2026-73646`) | **2 High + 2 Moderate** | **Đã khắc phục triệt để:** Thêm override **`"postcss": ">=8.5.23"`** trong `package.json`. Đã verify build CSS/Tailwind cả `@shd/web` và `@shd/admin` |
| **B — Dev/Lint CLI** | `cross-spawn` `7.0.6` (pulled bởi `eslint`: `CVE-2026-137199`, `CVE-2026-137198`, `CVE-2026-137197`) | **1 Critical + 2 High** | **Đã khắc phục triệt để:** Thêm override **`"cross-spawn": ">=7.1.1"`** trong `package.json`. Đã verify `pnpm lint` |
| **B — Dev/Lint CLI** | `minimatch` `10.2.6` (pulled bởi `typescript-eslint@8.72.1`: `CVE-2026-118764`, `CVE-2026-140006`) | **2 Moderate** | **Tồn lưu Dev-only có kiểm soát:** Bản vá đòi major `>=11.0.8`; chỉ chạy cục bộ/CI cho AST linter (không nhận input người dùng, không có trong bundle Production) |
| **B — Dev/Test Runner** | `vitest` `2.1.9`, `@vitest/mocker` `2.1.9`, `tinypool` `1.1.1`, `vite` `5.4.21`, `esbuild` `0.21.5` (`CVE-2026-47429`, `CVE-2026-104848`, `CVE-2026-104849`, `CVE-2026-112942`...) | **3 Critical + 1 High + 12 Moderate + 1 Low** | **Tồn lưu Dev-only có kiểm soát:** Yêu cầu nâng major từ `Vitest 2.x -> 4.x / Vite 6.x` trên toàn bộ config test của 6 workspace; không đóng gói vào Next.js runtime/build Production; không mở Vitest UI server trên mạng; lên kế hoạch nâng cấp ở R2 |

- **Cổng CI (`.github/workflows/ci.yml`):** Bổ sung chốt chặn bắt buộc `pnpm audit --prod --audit-level=high` (chặn hợp nhất nếu phát sinh lỗ hổng High/Critical runtime) bên cạnh bước `pnpm audit || true` để tiếp tục theo dõi danh mục dev-only.
