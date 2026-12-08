# SHD ADMIN — BASELINE AUDIT MANIFEST (FND-01)

> **Tài liệu:** Baseline Audit & Security Assessment Manifest  
> **Work Package:** WP01 (`FND-01`) — Chế độ chỉ đọc mã nguồn, kiểm chứng DB read-only & chạy test baseline  
> **Ngày kiểm kê:** 04/12/2026  
> **Git Repository:** `hoangthanhpro97/shd-tuhoctiengduc`  
> **Branch hiện tại:** `main`  
> **Commit `HEAD`:** `6380fefd545c0805dbf6e8afeaec679f93c56a0f`  
> **Trạng thái nghiệm thu cổng G1:** **CHƯA ĐẠT (G1 NOT PASSED)** — mới thực hiện `FND-01` & `FND-02`; chưa thực hiện `FND-03`–`FND-07`.

---

## 1. Phạm vi & Nguyên tắc phân loại Kiểm kê

### 1.1. Trạng thái Git & Thay đổi kể từ Commit `6380fef`

| Hạng mục | Kết quả kiểm chứng trực tiếp | Bằng chứng / Ghi chú |
|---|---|---|
| `git rev-parse HEAD` | `6380fefd545c0805dbf6e8afeaec679f93c56a0f` | Nhánh `main` đang đứng đúng tại commit `6380fef`. |
| Commit mới sau `6380fef` | **0 commits** (`git log 6380fef..HEAD` rỗng) | 5 commit liền trước: `619ff8a`, `087cd61`, `c868f63`, `4f7d599`, `263af8d`. |
| Thay đổi Working Tree | Chỉ có thư mục untracked `docs/references/` (và tài liệu `docs/admin/` của WP01 này) | Chưa chỉnh sửa bất kỳ mã nguồn ứng dụng, schema DB hay migration nào. |
| Nội dung chính của `6380fef` | Hybrid JSON Editor (`ImportJsonModal`, `validate-json`, Form ↔ JSON), Publish archive `v1 → v+1`, đồng bộ `/de-thi` từ Neon DB | 23 files trong `apps/admin` & `apps/web` (`+2,520 / -283`), không đụng khung phòng thi đóng băng. |

### 1.2. Thước đo Tách biệt 5 Tầng Hiện trạng (Chống đánh đồng trạng thái)

Mỗi thành phần trong hệ thống được phân biệt rạch ròi theo **5 tầng độc lập**:
1. **Schema (`packages/db/src/schema/tables.ts`):** Có khai báo `pgTable` trong mã nguồn ORM.
2. **Migration Repo (`packages/db/drizzle/`):** Có file `.sql` trong repository.
3. **Applied DB Live (Neon PostgreSQL):** Đã thực sự chạy migration trên database thực tế (được kiểm chứng bằng truy vấn read-only `SELECT` vào `__shd_migrations` & `information_schema`).
4. **Business Code (`apps/*`, `packages/*`):** Phân loại theo mức độ hoàn thiện mã nguồn nghiệp vụ:
   - `REAL`: Chạy nghiệp vụ thật end-to-end trên dữ liệu thực tế/hợp lệ, không phụ thuộc fallback giả lập làm luồng chính.
   - `PARTIAL`: Đã có luồng/API/DB nền tảng nhưng thiếu một phần ràng buộc, phân trang, transaction hoặc validation bắt buộc.
   - `MIXED_DEMO`: Code có cả luồng DB thật lẫn dữ liệu demo/con số heuristic trộn chung (ví dụ KPI/Leads/Auth fallback).
   - `MOCK`: Dùng giá trị cứng, log giả lập, mock cookie hoặc tự gán trạng thái thành công mà không gọi hệ thống ngoài.
   - `MISSING`: Chưa có mã nguồn nghiệp vụ thực thi (ví dụ `apps/worker` chỉ có `README.md`, hoặc phân hệ admin mới).
   - `BLOCKED`: Phụ thuộc yếu tố bên ngoài chưa có thông tin/chứng thực (API One Center CRM, Zalo ZNS/SMS, Google OAuth Prod, Pháp lý 4 miền).
   - `NOT_VERIFIED`: Chưa thể/chưa được kiểm chứng trực tiếp trong phiên rà soát này.
5. **Runtime Verified / Tests:** Kết quả thực thi thực tế từ Vitest/CI/E2E đối với chức năng đó.

---

## 2. Kết quả Kiểm chứng Tự động Baseline & Live DB Read-only

### 2.1. Kiểm tra Mã nguồn & Automated Tests (Chạy ngày 04/12/2026)

Trước khi chạy `pnpm check:secrets`, đã kiểm tra trực tiếp [scripts/check-secrets.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-secrets.mjs) (61 dòng): script chỉ đọc danh sách `git ls-files` và khớp regex các mẫu Private Key / AWS Key / Generic Secret Token / Social App Secret (bỏ qua `.env.example`, `check-secrets.mjs`, `engineering-rules.md`), không thực thi hay ghi dữ liệu.

| Lệnh kiểm tra | Kết quả | Chi tiết quan sát trực tiếp |
|---|---|---|
| `pnpm check:secrets` | **PASS** | `601 tracked files scanned. No secrets found.` |
| `pnpm check:deps` (`depcruise`) | **PASS** | `136 modules, 253 dependencies cruised`, 0 dependency violations. |
| `pnpm lint` (`eslint .`) | **PASS** | 0 lỗi, 0 cảnh báo. |
| `pnpm typecheck` | **PASS** | `tsc -b` + `@shd/web` (`tsconfig.typecheck.json`) + `@shd/admin` (`tsconfig.typecheck.json`) đạt. |
| `pnpm test` (`vitest run`) | **26 files PASS / 1 SKIPPED** | `178 tests passed | 2 skipped` (`packages/db/tests/integration/database.integration.test.ts` skip 2 integration tests vì chạy môi trường unit sandbox không truyền test DB URL tích hợp). |
| `next build` & Live E2E (tại `6380fef`, không chạy lại trong WP01) | **NOT_RE_RUN_IN_WP01** | Đã xác nhận `vercel.json` không tồn tại ở repo; Vercel Dashboard/logs thực tế là `NOT_VERIFIED`. |

### 2.2. Kiểm chứng Hiện trạng Database Live (Neon PostgreSQL — Truy vấn 100% Read-only `SELECT`)

> **Lưu ý:** Không chạy migration, seed, reset hay thay đổi dữ liệu trong WP01. Chỉ thực hiện truy vấn `SELECT` vào `information_schema`, `__shd_migrations`, `pg_roles` và đếm tổng số dòng (`COUNT(*)`) không truy xuất PII cá nhân.

| Thông số Database Live | Kết quả quan sát thực tế | So sánh với Schema / Repo |
|---|---|---|
| Database / Connection User | DB `shd-tuhoctiengduc` · `current_user = 'shd-tuhoctiengduc_owner'` | Đang chạy quyền **owner** trên Neon (chưa tách pool bằng role runtime hạn quyền). |
| Bảng (`BASE TABLE` public) | `49` bảng (`48` bảng nghiệp vụ + `__shd_migrations`) | Khớp `48` `pgTable` trong `packages/db/src/schema/tables.ts`; **nhưng `scripts/check-drift.mjs` vẫn hardcode `43` bảng**. |
| Views (`public`) | `10` views (`v_public_explanations`, `v_attempt_item_scores`, `v_masked_*`, `v_*_contactable_leads`) | Khớp danh sách kỳ vọng từ migration `0005` & `0009`. |
| Migrations đã áp dụng (`__shd_migrations`) | **`36` file** (từ `0000_enable_pgcrypto.sql` đến `0034_real_phone_envelope_encryption.sql`) | Khớp **36/36** file `.sql` trong `packages/db/drizzle/` (`meta/_journal.json` chỉ có 1 entry `0000_huge_the_phantom` do dùng runner tùy biến `scripts/migrate.mjs`). |
| Postgres Roles (`shd_*`) | **12 roles (`rolcanlogin = false` hết cả 12)** + `shd-tuhoctiengduc_owner` (`rolcanlogin = true`) | Trên Neon, 5 login roles (`shd_migrator`, `shd_app`, `shd_worker`, `shd_staff_api`, `shd_readonly`) bị `migrate.mjs:109` tạo dưới dạng `NOLOGIN`. |
| Số dòng thực tế (Counts) | `exams: 31`, `published_versions: 31`, `questions: 1678`, `answer_keys: 1678`, **`staff_users: 0`**, `learners: 4`, `leads: 1`, `crm_outbox: 0`, `crm_links: 1`, `admin_demo_leads: 18`, `admin_exam_drafts: 2`, `gift_codes: 4`, `site_settings: 2`, `exam_attempts: 9` | `staff_users` hoàn toàn trống (`0`); `admin_demo_leads` có `18` dòng mẫu; `exams` DB (`31`) ít hơn repo `content/exams` (`37`) đúng 6 đề (`osd-b2-test-05..10`). |

---

## 3. Kiểm kê Toàn bộ Kiến trúc, Routes, API & Thành phần Repo

### 3.1. Ứng dụng Quản trị `apps/admin` (`@shd/admin`)

- **UI Routes thực tế (`8` `page.tsx`):**
  1. `/` ([app/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/page.tsx)) → Dashboard KPI & Phễu (`MIXED_DEMO` — trộn `exam_attempts`, `leads`, `admin_demo_leads`, `+ 6`, `seoVisits = totalAttempts * 4`, `diktatAttempts = 25%` trong `kpi-service.ts:128-177`).
  2. `/login` ([app/login/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/login/page.tsx)) → Demo 1-Click Login (`MOCK` auth — cấp HMAC cookie từ `ADMIN_ROLE_DEFINITIONS`, không đọc `staff_users`).
  3. `/leads` ([app/leads/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/leads/page.tsx)) → Khách hàng & CRM (`MIXED_DEMO` / `PARTIAL` — gộp 18 demo leads + tối đa 50 live leads, chưa phân trang DB; `sync-crm` fake `'synced'` với mã `'OC-DEMO-...'`).
  4. `/exams` ([app/exams/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/exams/page.tsx)) → Ngân hàng Đề & Kiểm duyệt 4 bước (`REAL` cho đề đọc/nghe — hỗ trợ draft, No-Code Editor, Import JSON, AI-Check Zod, Teacher Approve, Publish transaction & versioning; thiếu kiểm soát concurrency locking & delete-reference guard).
  5. `/exams/new` ([app/exams/new/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/exams/new/page.tsx)) → Soạn đề mới Hybrid No-Code & Import JSON (`REAL`).
  6. `/exams/[id]/edit` ([app/exams/[id]/edit/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/exams/[id]/edit/page.tsx)) → Chỉnh sửa đề Form ↔ JSON Lossless (`REAL`).
  7. `/gift-codes` ([app/gift-codes/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/gift-codes/page.tsx)) → Quản lý Gift Codes (`PARTIAL` — CRUD DB bảng `gift_codes` thật, nhưng chưa có bảng/màn hình lịch sử sử dụng hay cấp entitlement cho học viên).
  8. `/settings` ([app/settings/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/settings/page.tsx)) → Cấu hình Banner (`PARTIAL` — sửa được 2 khóa `top_announcement_bar` & `floating_support_bar` trong `site_settings`, nhưng chưa quản lý Hero trang chủ, Menu/Footer hay Landing Pages).

- **API Routes thực tế (`20` `route.ts`):**
  - Auth & System (`5`): `/api/auth/demo-login` (`POST`, `MOCK`), `/api/auth/logout` (`POST`, `REAL` nhưng không có server session revocation list), `/api/auth/session` (`GET`, `REAL`), `/api/healthz` (`GET`, `REAL`), `/api/readyz` (`GET`, `REAL` — `SELECT 1`).
  - Dashboard & Leads (`4`): `/api/v1/dashboard` (`GET`, `MIXED_DEMO`), `/api/v1/leads` (`GET`, `MIXED_DEMO` + `LIMIT 50`), `/api/v1/leads/[id]/reveal-phone` (`POST`, `PARTIAL` — giải mã `AES-256-GCM` & ghi `admin_audit_logs`, còn nhánh đọc fallback khóa yếu), `/api/v1/leads/[id]/sync-crm` (`POST`, `MOCK` — gán `OC-DEMO-*` vào `crm_links`).
  - Exams CMS (`7`): `/api/v1/exams` (`GET`), `/api/v1/exams/drafts` (`GET`/`POST`), `/api/v1/exams/drafts/[id]` (`GET`/`PATCH`/`DELETE`), `/api/v1/exams/drafts/[id]/ai-check` (`POST`), `/api/v1/exams/drafts/[id]/approve` (`POST`), `/api/v1/exams/drafts/[id]/publish` (`POST`), `/api/v1/exams/drafts/validate-json` (`POST`) — **all `REAL`** (trừ việc thiếu confirm upload/reference check asset & AI-check là Zod validator chứ không phải LLM).
  - Gift Codes, Media, Settings (`4`): `/api/v1/gift-codes` (`GET`/`POST`, `PARTIAL`), `/api/v1/gift-codes/[code]` (`PATCH`, `PARTIAL`), `/api/v1/media/presign-upload` (`POST`, `PARTIAL` — tạo presigned PUT R2 600s, chưa có `confirm-upload`, chưa kiểm tra object thật trên R2 hay quota), `/api/v1/settings` (`GET`/`PUT`, `REAL` cho 2 banner).

- **Components & Services hiện hữu có thể tái sử dụng (`apps/admin`):**
  - Components: `AdminShell.tsx`, `ForbiddenScreen.tsx`, `DashboardClient.tsx`, `DemoLoginClient.tsx`, `LeadsClient.tsx`, `ExamsCatalogClient.tsx`, `NoCodeExamEditor.tsx`, `ImportJsonModal.tsx`, `QuestionEditorCard.tsx`, `R2AudioDropzone.tsx`, `GiftCodesClient.tsx`, `SettingsClient.tsx`.
  - Libs/Services: `roles.ts`, `auth.ts`, `session-token.ts`, `env.ts`, `db.ts`, `audit.ts`, `shell-context.ts`, `kpi-service.ts`, `leads-service.ts`, `exam-workflow.ts`, `exam-editor-mapper.ts`, `exam-drafts-service.ts`, `exams-catalog-service.ts`, `gift-codes.ts`, `gift-codes-service.ts`, `media-presign.ts`, `settings-service.ts`.

### 3.2. Ứng dụng Học viên `apps/web` (`@shd/web`)

- **UI Routes thực tế (`36` `page.tsx`):**
  - Public (`29`): `/`, `/de-thi`, `/de-thi/osd`, `/de-thi/goethe`, `/de-thi/telc`, `/de-thi/a1-a2`, `/de-thi/[slug]`, `/de-thi/[slug]/de-va-dap-an`, `/luyen-doc` (+ `osd`, `goethe`, `telc`, `[slug]`), `/luyen-nghe` (+ `osd`, `goethe`, `telc`, `[slug]`), `/chep-chinh-ta`, `/bai-mau` (+ `osd`, `goethe`, `telc`), `/bai-mau-schreiben` (+ `[slug]`), `/bai-mau-sprechen` (+ `[slug]`), `/hoc-tap`, `/ket-qua/[attemptId]`, `/tai-khoan`, `/tai-khoan-pro` (cần lưu ý `/tai-khoan-pro` vẫn hiển thị giá `299.000đ/tháng` trái Proposal §5.1).
  - Exam Room Route Group `(exam)` (`6`): `/lam-bai/[attemptId]`, `/de-thi/[slug]/giai-thich`, `/luyen-doc/[slug]/lam-bai`, `/luyen-nghe/[slug]/lam-bai`, `/chep-chinh-ta/[slug]`. **(Giữ đóng băng 100% UI/CSS phòng thi theo nguyên tắc sản phẩm).**
- **API Endpoints thực tế (`17` `route.ts`):**
  - `/api/healthz` (`GET`), `/api/readyz` (`GET` — kiểm tra `getAppPool()` & `getWorkerPool()`).
  - `/api/auth/google` (`GET`, **`MOCK`** — cấp `shd_auth_session = mock-...`; chỉ chặn khi vừa `NODE_ENV==='production'` vừa có `?mode=mock`).
  - `/api/v1/exams` (`GET`, **`PARTIAL`** — đọc `getAllPublicExams()` tĩnh thay vì `catalog-service.ts` DB!), `/api/v1/exams/[slug]` (`GET`, `REAL` — DB published ưu tiên + fallback file).
  - `/api/v1/attempts` (`POST`/`GET`, **`MIXED_DEMO`/`PARTIAL`** — fallback sang `local-attempt-store.ts` trên RAM nếu lỗi DB), `/api/v1/attempts/[id]` (`GET`), `/api/v1/attempts/[id]/answers` (`PUT`), `/api/v1/attempts/[id]/submit` (`POST`), `/api/v1/attempts/[id]/result` (`GET`) — cả 4 đều có nhánh rẽ sang RAM `local-attempt-store.ts`.
  - `/api/v1/attempts/[id]/lead-gate` (`POST`, **`MIXED_DEMO`/`MOCK`** — ghi DB `learners`/`leads`/`guardians`/`otp_challenges` qua `create_learner`/`upsert_learner_lead`/`create_guardian`/`issue_otp`, nhưng `OTP_PROVIDER` mặc định `'mock'` & log mã OTP ra console, chưa gửi ZNS/SMS thật).
  - `/api/v1/attempts/[id]/otp/verify` (`POST`, `PARTIAL` — verify OTP DB & gọi `recordConsent`, nhưng `recordConsent` hardcode `consentShdEducation: true`), `/api/v1/attempts/[id]/unlock` (`POST`, `REAL` DB entitlement trên phiên DB).
  - `/api/v1/account/gift-code` (`POST`, `PARTIAL` — tăng `used_count` trong DB nhưng chưa cấp entitlement bền vững gắn học viên/tài khoản).
  - `/api/v1/learning` (`GET`, `PARTIAL` — đọc từ JSON tĩnh `getSkillExercises`), `/api/v1/media/stream` (`GET`/`HEAD`, `PARTIAL` — proxy R2 nếu có `AUDIO_STORAGE_BASE_URL`, fallback đọc ổ đĩa local `apps/web/public/audio`), `/api/v1/public/settings` (`GET`, `REAL` — đọc 2 cấu hình banner từ DB).
- **Nội dung tĩnh / Fallback ngoài DB (`apps/web/data/`):**
  - `diktat-imported.ts`: `172` câu Diktat B1 qua `11` gói (chưa có bảng DB bài học Diktat).
  - `writing-fixtures.ts`: `8` bài mẫu Schreiben; `speaking-fixtures.ts`: `9` bài mẫu Sprechen (tĩnh TypeScript + contract Zod, chưa có CMS quản lý hay bảng DB).
  - `FloatingSupportBar.tsx:132` & `settings-service.ts:66`: link mặc định `"Du Học Nghề có Lương"` vẫn trỏ anchor giả `#shd-consult`.

### 3.3. Worker & Shared Packages

| Module / Package | Hiện trạng | Chi tiết kỹ thuật & Bằng chứng |
|---|---|---|
| `apps/worker` | `MISSING` | Chỉ có `README.md` (6 dòng); chưa có `package.json`, outbox worker hay webhook handler. |
| `packages/contracts` | `REAL` | 10 file schema Zod (`exam`, `fixture`, `grading`, `dialogue`, `lead`, `workstation`, `writing`, `speaking`, `problem-details`), `88` validation tests pass. |
| `packages/core` | `REAL` | 5 file grading engine (`scoring.ts`, `matching.ts`, `evaluate-attempt.ts`, `types.ts`, `index.ts`) hỗ trợ B1 & ÖSD B2 (`multiple_select`, `fill_in_blank`, `short_text`, điểm thập phân `0.25`/`0.5`), 8 grading tests pass. |
| `packages/db` | `PARTIAL` / `REAL` | `48` bảng + `36` migrations + `phone-envelope.ts` AES-GCM; tồn tại fallback key yếu `DEFAULT_DEMO_PII_SECRET` & `check-drift.mjs` lỗi thời (43 bảng). |
| `packages/adapters` | `MOCK` / `PARTIAL` | `PostgresGradingRepository` là `REAL`; `MockZnsAdapter` (`packages/adapters/src/index.ts:5-9`) chỉ `return true`. |
| `packages/config` & `packages/testing` | `REAL` | Enforce boundary import via `depcruise` (`architecture.test.ts` pass). |

### 3.4. Kho đề `content/exams` & Tài nguyên Audio

- **`content/exams/` (root):** `37` file `.json` public (`15` ÖSD B1 full 60 câu, `12` Goethe B1 full 60 câu, `10` ÖSD B2 từ `10–23` câu) + thư mục `_drafts/` (`17` file). **100% (`37/37`) file `.json` trong `content/exams/` chứa mảng `serverGradingKeys` (tổng `1,816` đáp án & `trapExplanationVi`)** ngay trong git working tree!
- **Audio local `apps/web/public/audio/`:** `300` file `.mp3` clean (`diktat`: 172, `osd-b1`: 60, `goethe-b1`: 48, `osd-b2`: 20) + `82` file gốc `raw-*`. Tất cả đã nằm trong `.gitignore`. Live Cloudflare R2 Dashboard/objects không kiểm tra trực tiếp trong WP01 (`NOT_VERIFIED`).

---

## 4. Security Audit & Đánh giá Rủi ro (`R01–R12` & `SEC-01–SEC-07`)

> **Chốt phạm vi:** Không sửa bất kỳ lỗi nào trong WP01. Mọi phát hiện dưới đây là đầu vào bắt buộc cho Giai đoạn G1/G2B trước khi mở dữ liệu thật.

| Mã Rủi ro | SEC Map | Phân loại | Bằng chứng Mã nguồn / DB | Nội bộ tự xử lý được | Phụ thuộc đối tác ngoài / Cấp quản lý |
|---|---|---|---|---|---|
| **R01** — Lộ đáp án trong Public Repo | `FND-06` | `REAL` (Lỗ hổng xác nhận) | `content/exams/*.json`: `37/37` file chứa `serverGradingKeys` (`1,816` đáp án) công khai nếu repo ở chế độ Public. | Gỡ đáp án ra khỏi repo mới / tách kho riêng / mã hóa fixture / CI check cấm secret-key leakage; giữ nguyên Git history an toàn theo phê duyệt. | **Ban Giám đốc / Owner GitHub:** Chuyển repo sang Private hoặc tách kho học liệu; lưu ý bản sao đã clone trước đó không thu hồi được; hiện trạng visibility của repo chưa truy vấn API GitHub (`NOT_VERIFIED`). |
| **R02** — Mock Google OAuth & OTP chưa gửi thật | `SEC-01`, `SEC-02` | `MOCK` | [google/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/auth/google/route.ts#L6-L22): Chỉ chặn `?mode=mock` ở prod; gọi `/api/auth/google` không query vẫn cấp cookie `mock-...`! [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L45): log OTP ra console; [adapters/src/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/adapters/src/index.ts#L5-L9): `MockZnsAdapter` trả `true`. | Tắt hoàn toàn đường mock trên Prod; cài OAuth2/PKCE flow, rate-limit, chống brute-force OTP, TTL, không log OTP. | **Google Cloud & Zalo ZNS/SMS:** Phải có Client ID/Secret đã duyệt callback domain thật + tài khoản OA/ZNS & mẫu template được Zalo phê duyệt. |
| **R03** — Admin Demo Login & Secret fallback | `M13.01`–`03` | `MOCK` / `PARTIAL` | [env.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/env.ts#L18-L25): Fallback secret `'shd-admin-dev-key'`; `staff_users` Live DB có `0` dòng; `roles.ts` lệch tên vai trò so với `tables.ts:145`. | Bắt buộc cấu hình secret ở prod (fail closed), bỏ `demo-login` ngoài staging cô lập, triển khai auth gắn bảng `staff_users` + thu hồi session. | **IT / Ban điều hành:** Phê duyệt danh sách nhân sự nội bộ, chính sách mật khẩu / MFA / Google Workspace SSO. |
| **R04** — Fallback khóa mã hóa PII & SHA-256 trực tiếp | `SEC-03` | `PARTIAL` | [phone-envelope.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/src/phone-envelope.ts#L12-L31): Fallback `'shd-demo-pii-encryption-key'`. [0034.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0034_real_phone_envelope_encryption.sql#L34-L66): `encode(digest(p_phone_raw, 'sha256'), 'hex')` không HMAC key và `COALESCE(..., '{"ct": "encrypted_envelope_payload"}')`. [session.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/session.ts#L10): `'development-only-visitor-pepper'`. | Fail-closed khi thiếu `PII_ENCRYPTION_KEY` / `VISITOR_TOKEN_PEPPER` ở Prod; thay hash SHA-256 trần bằng HMAC có key; migrate lại dữ liệu placeholder cũ. | **IT Infra & Pháp chế:** Cấp phát/quản lý key an toàn, quyết định đặt DB PII tại **VPS Việt Nam** theo Luật 91/2025/QH15. |
| **R05** — Consent pre-check & Hardcode server | `SEC-04`, `M14.01` | `PARTIAL` / `MOCK` logic | [LeadGateModal.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/lead-gate/LeadGateModal.tsx#L9): `consentShdEducation: true` tích sẵn! [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L76): hardcode `GranularConsentSchema.parse({ consentShdEducation: true })`. | Bỏ tích sẵn checkbox; truyền boolean thực từ client & verify nghiêm tại API; bổ sung UI/API thu hồi consent (`revoked`) & chặn CRM export. | **Pháp chế:** Phê duyệt nội dung văn bản `consent_texts` cho từng mục đích & chính sách lưu trữ. |
| **R06** — Kiểm tra tuổi & Xác minh phụ huynh | `SEC-04`, `M14.02` | `PARTIAL` | [lead.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/contracts/src/lead.ts#L18-L32): Nhận `birthYear` nhưng không đối chiếu chéo `currentYear - birthYear < 18` với `ageGroup`; chưa có luồng duyệt `guardians` thực. | Server đối chiếu `birthYear` vs `ageGroup`; chặn đẩy Lead tiếp thị khi `<18` mà `guardian.verification_status !== 'approved'`. | **Zalo ZNS & Pháp chế:** Phê duyệt quy trình xác nhận phụ huynh qua ZNS/hợp đồng pháp lý vị thành niên. |
| **R07** — RAM Fallback (`local-attempt-store`) | `SEC-05` | `MIXED_DEMO` | [attempts/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/v1/attempts/route.ts#L32-L39): Bất kỳ lỗi DB nào tự chuyển sang RAM `local-attempt-store` (`'x-shd-runtime': 'local-fixture'`). | Chặn tuyệt đối fallback RAM khi `NODE_ENV==='production'` hoặc dùng flag an toàn; trả `503`/`mapDatabaseError` minh bạch; seed đủ đề DB. | **Không** (100% xử lý nội bộ). |
| **R08** — CRM Sync giả (`OC-DEMO-*`) & thiếu Worker | `SEC-07`, `M09` | `MOCK` / `MISSING` | [leads-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/leads-service.ts#L322-L328): Ghi `'synced'` & `OC-DEMO-...` thẳng vào `crm_links` không qua `crm_outbox`. `apps/worker` chỉ có `README.md`. | Cấm ghi `synced` giả; chuyển API sang đẩy bản ghi sạch vào `crm_outbox` & xây worker `FOR UPDATE SKIP LOCKED`, retry, DLQ, webhook. | **One Center CRM:** Chưa có tài liệu API, sandbox, HMAC secret, custom fields & SLA webhook → **BLOCKED cho sync thật (G6A)**. |
| **R09** — KPI Dashboard trộn Demo & số ước đoán | `SEC-07`, `M01` | `MIXED_DEMO` | [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts#L139-L176): Trộn `demoTotal + 6`, `seoVisits = totalAttempts * 4`, `diktatAttempts = 25%`, đếm `synced` từ `admin_demo_leads`. | Loại `admin_demo_leads` & hệ số `+6`/`x4`/`25%` khỏi KPI Production; chỉ dùng dữ liệu DB thật (hiển thị `N/A` nếu chưa có nguồn). | **Marketing/Kế toán (cho CAC/ROI):** Cần nguồn chi phí & CRM đối soát cho M01.02 R2. |
| **R10** — Gift Code chỉ tăng `used_count`, thiếu Entitlement | `M10.02`, `M10.03` | `PARTIAL` | [gift-code/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/v1/account/gift-code/route.ts#L41-L65): Chỉ cộng `used_count + 1` trên `gift_codes`, trả JSON `daysGranted` mà không lưu lịch sử nhận mã hay quyền hạn sử dụng theo user. | Thêm bảng/cột redemption & entitlement transaction chống redeem lặp / race condition, kiểm tra quyền trên server (thuộc R2 nếu PO chưa duyệt đẩy vào R1). | **Product Owner:** Xác nhận phạm vi quyền lợi thực tế mà Gift Code mở khóa (nếu áp dụng ở MVP). |
| **R11** — R2 Object Integrity, Quota & Xóa tham chiếu | `M06` | `PARTIAL` | [media-presign.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/media-presign.ts#L107-L147): Chỉ phát presigned PUT, không verify upload hoàn tất (`HeadObject`/checksum) hay tham chiếu trước khi xóa. | Bổ sung endpoint `confirm-upload`, lưu size/checksum/orphan check vào `assets`, chặn xóa asset đang gán vào `stimuli`. | **Cloudflare R2:** Xác nhận cấu hình CORS bucket, giới hạn storage & cảnh báo chi phí trên R2 Dashboard (`NOT_VERIFIED`). |
| **R12** — DB Roles trên Neon, Logging & Backup/Restore | `SEC-06`, `M14`, `M15` | `PARTIAL` / `NOT_VERIFIED` | Live DB: `current_user = shd-tuhoctiengduc_owner`; tất cả 12 `shd_*` là `NOLOGIN`. `0031.sql:104` cấp `SELECT ON answer_keys` cho `shd_staff_api`. Chưa có backup/restore test. | Rà soát bỏ quyền `SELECT` `answer_keys` khỏi role web/admin runtime không cần thiết; chuẩn hóa logging correlation ID (che PII). | **IT / DBA:** Cấu hình login role tách biệt trên Neon/VPS, test backup snapshot & diễn tập restore (RPO/RTO). |

---

## 5. Đối chiếu Mâu thuẫn giữa 3 Tài liệu Nguồn & Mã nguồn (`6380fef`)

1. **Số phiên bản Migration & PII/Hybrid JSON (`PROPOSAL V3.0` vs Codebase & Báo cáo v1.1):** `PROPOSAL V3.0` (tr.1, §2.2, §7.1–7.2) ghi hệ thống đang dừng ở Migration `0033`, chưa có Hybrid JSON Editor và `phone_encrypted` chỉ là placeholder `'{"ct": "encrypted_envelope_payload"}'`. Thực tế tại `6380fef` (đúng như `BÁO CÁO v1.1`): đã áp dụng **36 file đến `0034_real_phone_envelope_encryption.sql`** trên Neon, đã có `ImportJsonModal` + Editor 2 chế độ Form↔JSON + publish archive/replace, `LeadGateModal.tsx` đã sửa không gửi `parentPhoneNumber` cho người lớn, và `phone-envelope.ts` đã cài AES-256-GCM (chỉ còn fallback secret yếu). Tuy nhiên `scripts/check-drift.mjs` lại mâu thuẫn ngược khi vẫn kiểm tra `43` bảng cũ.
2. **Trang `/tai-khoan-pro` thương mại (`PROPOSAL §5.1` vs `apps/web`):** `PROPOSAL V3.0` (§5.1, §6.2) yêu cầu gỡ bỏ bảng giá bán gói Pro khỏi `tuhoctiengduc.shdeducation.vn` để tránh nghĩa vụ Thông báo Website TMĐT. Thực tế `apps/web/app/(public)/tai-khoan-pro/page.tsx:17` **vẫn hiển thị giá `299.000đ / tháng`** kèm form giả lập (`setSubmitted(true)`).
3. **Đồng bộ Catalog Web API vs SSR Page (`HEAD 6380fef`):** Commit `6380fef` đã đưa `catalog-service.ts` (`listPublicExams`) lên các trang SSR `/de-thi`, `/de-thi/osd`, `/de-thi/goethe`, `/de-thi/telc`; nhưng endpoint **`GET /api/v1/exams` (`apps/web/app/api/v1/exams/route.ts:8`) vẫn gọi `getAllPublicExams()`** (chỉ đọc file JSON tĩnh), gây lệch giữa API và giao diện web khi có đề mới xuất bản từ CMS.
4. **Kho đề 47 Full Test vs Dữ liệu B2 thực tế (`PROPOSAL` & `content/exams`):** Repo hiện có `37` file JSON, chỉ `27` đề B1 đủ 60 câu (`15` ÖSD B1 + `12` Goethe B1); toàn bộ `10` file ÖSD B2 chỉ mới có `10–23` câu/đề (`osd-b2-test-05..10` thậm chí chưa được seed lên Neon DB `31` đề).
5. **Tên Role & Số lượng Route Admin (`BÁO CÁO v1.1` vs `roles.ts` vs `tables.ts`):** `tables.ts:145` ràng buộc `staff_users.role` theo 5 giá trị `('admin', 'teacher', 'advisor', 'dpo', 'auditor')`, trong khi `apps/admin/lib/roles.ts` dùng 3 tên `('super_admin', 'teacher', 'consultant')`. Báo cáo v1.1 thống kê 5 route UI Admin nhưng codebase thực tế có **8 route UI** (`/`, `/login`, `/leads`, `/exams`, `/exams/new`, `/exams/[id]/edit`, `/gift-codes`, `/settings`) và **20 API routes**.
6. **Phân kỳ R1 vs P0 cho CRM (`KẾ HOẠCH v1.0` vs `PROPOSAL §7.2`):** `KẾ HOẠCH v1.0` xếp `M09 One Center CRM` & `M10 Gift Codes nâng cao` vào **R2**, trong khi `M09` được gán nhãn **P0** (bắt buộc cho Production MVP theo `PROPOSAL §7.2`). Điều này hoàn toàn nhất quán nếu tách rạch ròi 2 mốc: **R1 = Investment Demo Ready** (`M01`–`M08`, `M11`, `M13` — 10 phân hệ / 43 nhóm trên dữ liệu thử nghiệm cô lập) và **Production MVP / R2** (bắt buộc mở khóa `M09`, `SEC-01`–`SEC-07`, `M14`/`M15`).
7. **Tồn tại Dữ liệu Bài học Tĩnh & Constraint `assets` (`M05`, `M06`):** `Diktat` (172 câu), `Schreiben` (8 bài), `Sprechen` (9 bài) hiện đều ở dạng file TypeScript trong `apps/web/data/` (không có bảng DB bài học riêng), và bảng `assets` (`tables.ts:214`) chỉ cho phép `('audio_mp3', 'image_png', 'image_webp')` (chưa hỗ trợ tài liệu PDF `'document_pdf'` cho `M06.03`).

---

## 6. Danh sách Hạng mục `NOT_VERIFIED`

Các hạng mục sau chưa thể kiểm chứng trực tiếp bằng công cụ rà soát trong WP01 và phải xác minh trước cổng **G2B / G8**:
1. **GitHub Repository Visibility thực tế:** Chưa gọi API GitHub hoặc kiểm tra Settings để xác nhận repo đang Public hay Private.
2. **Vercel Deployment & Environment Variables:** Chưa truy cập Vercel Dashboard cho `apps/web` và `apps/admin` (biến môi trường Production thực tế, Allowlist/Private access, domain mapping).
3. **Cloudflare R2 Dashboard:** Chưa kiểm tra trực tiếp bucket `shd-audio-tuhoctiengduc`, dung lượng thực tế (`885,75 MB` theo Proposal), cấu hình CORS cho Presigned PUT từ `apps/admin`, và ngưỡng chi phí.
4. **One Center CRM & Zalo ZNS/SMS:** Chưa có tài liệu API, sandbox, HMAC webhook key, bảng Custom Fields (năm tốt nghiệp, nhánh xoay trục, có người thân ở Đức) hay chi phí thực tế.
5. **Google OAuth Production Credentials:** Chưa kiểm tra Google Cloud Console Client ID/Secret & Authorized Redirect URIs cho tên miền thật.
6. **Chứng thực Pháp lý 4 Miền & Chi phí VPS Việt Nam:** Chưa kiểm chứng hồ sơ ĐKKD 4 miền, thông báo TMĐT `online.gov.vn` cho `khoahoc.shdeducation.vn`, tư cách pháp lý lưu giữ/hủy dữ liệu và báo giá VPS nội địa.
7. **Backup / Restore & Runtime Concurrency Test:** Chưa kiểm thử diễn tập restore database + media hay kiểm thử đồng thời (race condition) cho Gift Code & Publish đề trong WP01.
8. **Integration Tests với Test DB (`packages/db/tests/integration/database.integration.test.ts`):** Đang ở trạng thái skipped (`2 tests`) trong lần chạy `pnpm test` sandbox vừa qua.

---

## 7. DB Snapshot & Rollback Readiness (`FND-07` — Read-Only Verification)

> **Cập nhật WP03 (05/12/2026):** Ghi nhận tình trạng sẵn sàng snapshot & rollback chỉ ở chế độ đọc (không chạy migration/seed/reset DB thật).

### 7.1. Baseline Snapshot Trước Khi Mở Dữ liệu / Migration `0035+`
- **Database hiện hành (Neon):** `shd-tuhoctiengduc` (`current_user = shd-tuhoctiengduc_owner`), đã áp dụng **`36/36`** file migration (`0000_enable_pgcrypto.sql` → `0034_real_phone_envelope_encryption.sql`), **`48`** bảng nghiệp vụ + `__shd_migrations`, **`10`** views bảo mật.
- **Kiểm tra lệch schema (`scripts/check-drift.mjs`):** Đã đồng bộ từ `43` bảng lên đầy đủ **`48`** bảng khớp 100% với [tables.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/src/schema/tables.ts) (bổ sung `site_settings`, `admin_audit_logs`, `admin_demo_leads`, `admin_exam_drafts`, `gift_codes`).
- **Tồn đọng đã khóa vết chờ `WP12 / SEC-06`:** Migration `0031` còn cấp `SELECT ON answer_keys` cho `shd_staff_api` và 12 role `shd_*` trên Neon đang `NOLOGIN`. `check-drift.mjs` vẫn chạy ở chế độ cảnh báo tới khi `WP12` đóng bằng cờ `--strict-sec06`.

### 7.2. Quy trình Snapshot & Rollback Chuẩn Trước Mọi Migration Mới (`WP04`+)
1. **Chụp Snapshot Bắt buộc (Pre-Migration Gate):** Trước khi chạy bất kỳ migration `0035+` nào, DBA/Tech Lead tạo Neon Branch Snapshot (hoặc `pg_dump --format=custom --no-owner` trên Staging/VPS) và lưu checksum đối chứng kèm biến `PII_ENCRYPTION_KEY` bảo mật ngoài repo.
2. **Chiến lược Migration Additive / Expand-Contract:** Mọi migration mới trong `WP04`–`WP14` phải chỉ định rõ **Expand** (thêm cột `nullable`, bảng mới, hàm mới) trước khi chuyển code đọc/ghi; **cấm `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` trong giờ hoạt động** trừ khi đã tách qua phase Contract sau UAT.
3. **Kế hoạch Hoàn tác (Rollback Procedure):**
   - *Hoàn tác Ứng dụng (Zero-DB Rollback):* Revert/redeploy container `@shd/admin` hoặc `@shd/web` về commit ổn định gần nhất (`WP01: 9f6c378`, `WP02: 4a8102c`) vì toàn bộ thay đổi WP02–WP03 đều không sửa DDL.
   - *Hoàn tác Dữ liệu / Schema (WP04+):* Khôi phục về Neon Point-in-Time / Pre-Migration Branch đã tạo ở Bước 1, sau đó chạy lại `pnpm check:deps && pnpm db:check-drift` để xác nhận đủ 48+ bảng & 10 views.
4. **Hạng mục còn `NOT_VERIFIED` trước G8:** Thực thi diễn tập restore thực tế kèm phát Audio R2 (`E2E-15`) và chạy `packages/db/tests/integration/database.integration.test.ts` với `TEST_DATABASE_URL` hợp lệ.

### 7.3. Ghi chú Migration `0035` (`WP04`) & Hoàn tác
- **Phạm vi DDL `0035_staff_auth_sessions_and_pii_hmac.sql`:** Hoàn toàn additive & non-destructive — bổ sung 4 cột (`password_hash`, `token_version`, `last_login_at`, `updated_at`) trên `staff_users`, tạo bảng `staff_sessions` (`49` bảng nghiệp vụ), mở rộng constraint `admin_audit_logs`, và hỗ trợ tham số `p_phone_hash` keyed HMAC tùy chọn ở `create_learner` / `issue_otp` mà vẫn giữ nguyên `31` đề thi & hồ sơ hiện hữu.
- **Hoàn tác an toàn nếu rollback `WP04`:** Deploy lại commit trước (`49e32b1`), chạy `ALLOW_ADMIN_DEMO_LOGIN=true` chỉ ở môi trường Demo (tuyệt đối không trên Prod); không cần xóa bảng `staff_sessions` hoặc các cột additive vì tương thích ngược 100% với schema cũ. Nếu buộc phải hoàn tác DDL về `0034`, khôi phục Neon snapshot chụp trước `0035` hoặc `DROP TABLE IF EXISTS staff_sessions` + trả signature `create_learner`/`issue_otp` về `0034`/`0010` theo script có kiểm soát.

### 7.4. Ghi nhận Migration `0036` (`WP06` — Catalog Topics & Media Vault Integrity)
- **Migration mới (additive-only):** [0036_catalog_topics_and_media_integrity.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0036_catalog_topics_and_media_integrity.sql) nâng tổng số bảng công khai lên **`51` bảng** (`50` bảng nghiệp vụ + `__shd_migrations` khi liệt kê trên Postgres Live; `51` trong `EXPECTED_SCHEMA_TABLES` khớp `tables.ts`).
- **Nội dung DDL additive:**
  - Mở rộng `levels`, `exam_standards`, `skills`, `question_types` (`is_active`, `description`, `display_order`, `updated_at`) giữ nguyên dữ liệu hiện có.
  - Tạo `learning_topics` và `exam_topic_tags` với khóa ngoại `ON DELETE RESTRICT` trên `topic_id` để chống xóa chủ đề đang gắn đề.
  - Mở rộng `assets` (`image_jpg`, `document_pdf`, `upload_status` mặc định `'verified'` cho asset cũ và `'pending'` cho presign mới, `sha256_checksum`, `uploaded_by`, `original_filename`, `verified_at`, `updated_at`) và bổ sung actions audit Catalog/Media trên `admin_audit_logs`.
- **Hoàn tác an toàn nếu rollback `WP06`:** Deploy lại app ở commit `WP05` (`bacbb3c`); các cột additive & 2 bảng mới không ảnh hưởng luồng Web hay đề thi hiện hữu (`31` đề). Nếu cần hoàn tác schema, khôi phục Neon snapshot chụp trước `0036` (không chạy `DROP` tùy tiện trong giờ hoạt động).

### 7.5. Ghi nhận Migration `0037` & `0038` (`WP07` — Workflow Kiểm duyệt, Phiên bản Đề & Audit)
- **Migrations mới (additive-only, `0` bảng mới):** [0037_exam_workflow_reviews_and_audit.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0037_exam_workflow_reviews_and_audit.sql) và [0038_content_reviews_security_definer.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0038_content_reviews_security_definer.sql) giữ nguyên **`51` bảng** (`tables.ts` / `EXPECTED_SCHEMA_TABLES`), không sửa đổi dữ liệu hay cấu trúc câu hỏi hiện hữu (`31` đề thi, `1678` câu hỏi, `1678` đáp án).
- **Nội dung DDL additive:**
  - Mở rộng `content_reviews` thêm cột nullable `draft_id` (`REFERENCES admin_exam_drafts(id) ON DELETE CASCADE`) và `reviewer_email`, cho phép `version_id` nullable khi gắn `draft_id` (`CHECK (version_id IS NOT NULL OR draft_id IS NOT NULL)`), giữ nguyên bất biến `Zero-Direct-Write (INV-34)` trên `content_reviews` qua hàm `SECURITY DEFINER` `record_draft_content_review(...)` cấp quyền `EXECUTE` cho `shd_staff_api`.
  - Mở rộng `chk_admin_audit_logs_action` thêm `REJECT_EXAM_DRAFT`, `ROLLBACK_EXAM_VERSION`, `UNPUBLISH_EXAM_VERSION`.
- **Hoàn tác an toàn nếu rollback `WP07`:** Deploy lại app ở commit `WP06` (`cee25dd`); cột `draft_id`/`reviewer_email`, hàm `record_draft_content_review` và action bổ sung hoàn toàn tương thích ngược với code WP06. Nếu buộc phải hoàn tác DDL về `0036`, khôi phục Neon snapshot chụp trước `0037`.

### 7.6. Ghi nhận Migration `0039` (`WP08` — CMS Quản lý Bài học 4 kỹ năng, Diktat/Shadowing & Lộ trình CEFR)
- **Migration mới (additive-only):** [0039_learning_lessons_cms.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0039_learning_lessons_cms.sql) nâng tổng số bảng công khai lên **`52` bảng** (`learning_lessons`), bảo toàn 100% `31` đề thi, `1678` câu hỏi, `1678` đáp án và bất biến `Zero-Direct-Write (INV-34)`.
- **Nội dung DDL additive:**
  - Tạo bảng `learning_lessons` (`slug`, `lesson_type`, `level_code` tham chiếu `levels.code`, `exam_standard_code`, `title`, `summary`, `status` gồm `draft | published | archived`, `display_order`, `audio_asset_id` tham chiếu `assets.id ON DELETE RESTRICT`, `payload` JSONB, `created_by`, `updated_by`, `published_at`, `created_at`, `updated_at`) kèm index `(lesson_type, level_code, status, display_order)`.
  - Mở rộng `chk_admin_audit_logs_action` thêm `CREATE_LESSON`, `UPDATE_LESSON`, `PUBLISH_LESSON`, `ARCHIVE_LESSON`, `REORDER_LESSONS` và cấp quyền least-privilege (`shd_app` chỉ `SELECT` bài `published` ở tầng ứng dụng).
- **Hoàn tác an toàn nếu rollback `WP08`:** Deploy lại app ở commit `WP07` (`6893be7`); Web tự động đọc fixture tĩnh nếu chưa truy vấn `learning_lessons`. Nếu buộc phải hoàn tác DDL về `0038`, khôi phục Neon snapshot chụp trước `0039`.

### 7.7. Ghi nhận Migration `0040` (`WP09` — Quản lý Học viên `/students`, Mục tiêu học & Audit)
- **Migration mới (additive-only, `0` bảng mới):** [0040_student_learning_goals_and_audit.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0040_student_learning_goals_and_audit.sql) giữ nguyên **`52` bảng** (`tables.ts` / `EXPECTED_SCHEMA_TABLES`), bảo toàn 100% `31` đề thi, `1678` câu hỏi, `1678` đáp án và bất biến `Zero-Direct-Write (INV-34)`.
- **Nội dung DDL additive:**
  - Bổ sung 5 cột nullable trên `learners` (`learning_goal_code`, `target_level_code`, `academic_notes`, `goal_updated_at`, `goal_updated_by`) và index phục vụ phân trang/lịch sử (`idx_learners_created_at_desc`, `idx_exam_attempts_learner_started`, `idx_learning_events_visitor_created`).
  - Tạo hàm `SECURITY DEFINER` `update_learner_learning_goal(...)` (owner `shd_auth_admin`, cấp `EXECUTE` cho `shd_staff_api`) giúp cập nhật mục tiêu học trên `learners` và đồng bộ `leads.learning_goal_id` mà không cấp quyền ghi trực tiếp lên bảng bảo mật `learners`/`leads` (`INV-34`).
  - Mở rộng `chk_admin_audit_logs_action` thêm `VIEW_STUDENT_DETAIL`, `UPDATE_LEARNER_GOAL`.
- **Hoàn tác an toàn nếu rollback `WP09`:** Deploy lại app ở commit `WP08` (`110105e`); các cột nullable mới hoàn toàn tương thích ngược. Nếu buộc phải hoàn tác DDL về `0039`, khôi phục Neon snapshot chụp trước `0040`.

### 7.8. Ghi nhận Migration `0041` (`WP10` — Lead Lifecycle "Không Bỏ Sót" `/leads` & Kiểm soát Consent)
- **Migration mới (additive-only, `0` bảng mới):** [0041_lead_lifecycle_and_consent_controls.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0041_lead_lifecycle_and_consent_controls.sql) giữ nguyên **`52` bảng** (`tables.ts` / `EXPECTED_SCHEMA_TABLES`), bảo toàn 100% `31` đề thi, `1678` câu hỏi, `1678` đáp án, `Zero-Direct-Write (INV-34)` và `INV-40`.
- **Nội dung DDL additive:**
  - Mở rộng `leads` thêm `lifecycle_group` (5 nhóm vòng đời + `unclassified`), `lifecycle_tier` (`hot | warm | nurture`), `expected_graduation_year`, `has_relatives_in_germany`, `tier_updated_at`, `marketing_opt_out_at` kèm index lọc phân trang.
  - Tạo các hàm `SECURITY DEFINER` (`update_lead_lifecycle`, `revoke_lead_marketing_consent`, `update_guardian_verification_status`, mở rộng `upsert_learner_lead`) đều có owner `shd_auth_admin`, giữ nguyên không cấp `INSERT/UPDATE/DELETE` trực tiếp cho `shd_staff_api`.
  - Mở rộng `chk_lead_signals_signal_type` & `chk_admin_audit_logs_action` (`UPDATE_LEAD_LIFECYCLE`, `REVOKE_LEAD_CONSENT`, `UPDATE_GUARDIAN_STATUS`, `REVEAL_PHONE_RATE_LIMITED`).
- **Hoàn tác an toàn nếu rollback `WP10`:** Deploy lại app ở commit `WP09` (`81e5a80`); các cột & hàm bổ sung tương thích ngược. Nếu buộc phải hoàn tác DDL về `0040`, khôi phục Neon snapshot chụp trước `0041`.

### 7.9. Ghi nhận Migration `0042` (`R1-HOTFIX` — Sửa quyền đọc view `v_masked_consents`) & Hoàn tác
- **Migration mới (additive-only, `0` bảng mới):** [0042_fix_v_masked_consents_grants.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0042_fix_v_masked_consents_grants.sql) giữ nguyên **`52` bảng**, bảo toàn 100% `31` đề thi, `1678` câu hỏi, `1678` đáp án và `INV-34` (Zero-Direct-Write).
- **Nội dung:** `GRANT SELECT ON TABLE "consents" TO shd_auth_admin;` (chỉ đọc cho chủ sở hữu view `v_masked_consents`, không cấp bất kỳ quyền `INSERT/UPDATE/DELETE` nào) và `GRANT SELECT ON TABLE "v_masked_consents" TO shd_staff_api, shd_app, shd_worker, shd_readonly;`. Đã kiểm tra chéo cả `10/10` security views trên Neon: `10/10` views truy vấn `OK`.
- **Hoàn tác an toàn nếu rollback `0042`:** Chạy `REVOKE SELECT ON TABLE "consents" FROM shd_auth_admin;` (không ảnh hưởng dữ liệu bảng hoặc schema). Lưu ý lỗi `INV-40` có sẵn từ `0032` (`shd_staff_api` có `SELECT ON learners`) đã được xử lý tiếp theo tại Migration `0043` (`QH-02`).

### 7.10. Ghi nhận Migration `0043` (`QH-02 / Q08` — Đóng `INV-40` & Database Least Privilege) & Hoàn tác
- **Migration mới (additive-only + siết quyền, `0` bảng mới, `1` Security Barrier View mới):** [0043_db_least_privilege_inv40.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0043_db_least_privilege_inv40.sql) giữ nguyên **`52` bảng**, `31` đề thi, `1678` câu hỏi, `1678` đáp án, `32` bài học CMS và bất biến `INV-34`.
- **Nội dung DDL & Phân quyền:**
  - Tạo Security Barrier View `v_staff_learners` (`WITH (security_barrier = true)`, owner `shd_auth_admin`, `GRANT SELECT` chỉ cấp cho `shd_staff_api`) cung cấp cột học vụ/vận hành + `phone_masked` trích ngay trong SQL mà tuyệt đối không xuất `phone_hash` hay `phone_encrypted`.
  - Tạo hàm `SECURITY DEFINER` `get_lead_phone_envelope_for_reveal(p_lead_id uuid)` (owner `shd_auth_admin`, cấp `EXECUTE` riêng cho `shd_staff_api`) phục vụ luồng giải mã SĐT 1 bản ghi sau RBAC + rate limit + audit.
  - Chạy `REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners", "guardians" FROM PUBLIC, shd_staff_api, shd_readonly, shd_worker, shd_app;` đóng dứt điểm vi phạm **`INV-40`** (`node scripts/check-drift.mjs` Exit 0: `52/52` bảng, `11/11` views, `INV-34` PASS, `INV-40` PASS).
- **Hoàn tác an toàn nếu rollback `0043`:** Redeploy commit `QH-01` (`3fedfb7`) nếu cần đọc lại bảng trực tiếp trong trường hợp khẩn cấp và chạy `GRANT SELECT ON TABLE "learners" TO shd_staff_api, shd_readonly;` (không khuyến nghị trừ khi rollback khẩn cấp); view `v_staff_learners` & hàm `get_lead_phone_envelope_for_reveal` không ảnh hưởng schema bảng gốc. Khôi phục đầy đủ qua Neon Branch snapshot chụp trước `0043` nếu cần quay nguyên trạng DDL.

---

## 8. Tổng hợp Thực thi R1 (`WP01`–`WP11` + `R1-HOTFIX`, Schema `52` bảng) & Runtime Smoke Test (`06/12/2026`)

> **Ràng buộc trung thực:** Kết quả dưới đây ghi nhận đúng sự thật từ các lệnh DB/CI/build tự động và lần chạy Runtime Smoke Test `next start` sau `R1-HOTFIX` ngày `06/12/2026`. **Tuyệt đối không đánh dấu `M3`, `M4`, `UAT Passed` hay `Production Ready`**; yêu cầu Product Owner trực tiếp UAT trên trình duyệt trước khi ký chốt cổng R1 (`G2A`).

### 8.1. Chuỗi Commit Cục bộ R1 (`6380fef..HEAD` — chưa `git push`)

| Work Package | Commit | Phạm vi chính | Migration DDL | Trạng thái sau `R1-HOTFIX` Smoke |
|---|---|---|---|---|
| **WP01** | `9f6c378` | `docs/admin/` Single Source of Truth (`FND-01`, `FND-02`), `.gitignore` `docs/references/` | Không | Đã phê duyệt (G1 Conditional) |
| **WP02** | `4a8102c` | Navigation Shell 5 nhóm theo role & Shared UI Kit (`FND-03`, `FND-04`) | Không | `M2` (Pre-UAT Ready · Smoke PASS) |
| **WP03** | `49e32b1` | Demo isolation, secret/answer-key scan, freeze guard, check-drift (`FND-05..07`) | Không | G1 Conditional Pass |
| **WP04** | `2f48f03` | Auth thật `staff_users`, chuẩn 5 role, session revocation, fail-closed PII (`M13`, `SEC-03`) | `0035` (`49` bảng) | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **WP05** | `bacbb3c` | Chặn RAM fallback `/attempts/*`, vá consent/`<18`, KPI real-only (`SEC-04`, `SEC-05`, `SEC-07`, `M01`) | Không | `M2` (Pre-UAT Ready · Smoke `/` & API `200` sau `R1-HOTFIX`) |
| **WP06** | `cee25dd` | Master Catalog `/catalog` & R2 Media Vault `/media` (`M02`, `M06`) | `0036` (`51` bảng) | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **WP07** | `6893be7` | Quy trình 4 bước, optimistic lock `409`, `/exams/reviews`, rollback version (`M03`, `M04`) | `0037`, `0038` | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **WP08** | `110105e` | CMS bài học 4 kỹ năng, Diktat/Shadowing, Lộ trình CEFR & đồng bộ public (`M05`) | `0039` (`52` bảng) | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **WP09** | `81e5a80` | Hồ sơ học viên `/students`, ẩn PII với `teacher`, kết quả theo version, mục tiêu (`M07`) | `0040` (`52` bảng) | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **WP10** | `81ec0a8` | Lead Lifecycle `/leads`, 5 nhóm vòng đời, `lead_signals`, consent/guardian & rate-limit (`M08`) | `0041` (`52` bảng) | `M2` (Pre-UAT Ready · Smoke `/leads` & API `200` sau `0042`) |
| **WP11** | `dc14264` | Website CMS 5 tab `/settings`, XSS sanitizer, lịch `Asia/Ho_Chi_Minh`, gỡ `299.000đ` & `#shd-consult` (`M11`, §5.1) | Không (`0`) | `M2` (Pre-UAT Ready · Smoke PASS `200`) |
| **R1-Closeout & Hotfix** | `69e82cc` + `R1-HOTFIX` | Sửa `admin_exam_drafts.workflow_status` tại `kpi-service.ts`, cấp `GRANT SELECT ON consents TO shd_auth_admin` (`0042`), đồng bộ hồ sơ | `0042` (`52` bảng) | `11/11` Admin HTTP `200` & `3/3` Web PASS |

### 8.2. Tình trạng Schema DB Live (Neon PostgreSQL · `06/12/2026`)
- **Migrations áp dụng (`__shd_migrations`):** Tới **`0042_fix_v_masked_consents_grants.sql`** (`52/52` bảng nghiệp vụ khớp `tables.ts`, `10/10` security views hoạt động).
- **Kiểm định Drift (`node scripts/check-drift.mjs`):** `52/52` bảng khớp, `10/10` views khớp, **`INV-34` (Zero-Direct-Write) PASS**; ghi nhận lỗi tồn lưu từ `0032` là `INV-40` (`shd_staff_api` có `SELECT ON learners`, theo dõi đóng tại `WP12 / SEC-06`).
- **Tồn kho học liệu (`node scripts/verify-seed.mjs`):** **`31 exams, 1678 questions, 1678 answer keys`** (khớp parity, không bị thay đổi).
- **Nhân sự hạt giống (`staff_users`):** Đủ `5` tài khoản chuẩn đang `is_active = true` (`admin@shd.edu.vn`, `teacher@shd.edu.vn`, `advisor@shd.edu.vn`, `dpo@shd.edu.vn`, `auditor@shd.edu.vn`).

### 8.3. Bộ Kiểm tra Tự động Sau `R1-HOTFIX`
- `pnpm lint`: **PASS** (`0` errors, `0` warnings).
- `pnpm typecheck`: **PASS** (`tsc -b`, `@shd/web`, `@shd/admin`).
- `pnpm check:deps`: **PASS** (`151 modules, 290 dependencies cruised`, `0` violations).
- `pnpm check:secrets`: **PASS** (`709` files tracked sạch trước hotfix; chạy lại sau cập nhật docs).
- `pnpm test`: **40 passed | 1 skipped (41) test files**, **`249 passed | 2 skipped (251) tests`** (`wp05-kpi-dashboard.test.tsx` đã bổ sung assert SQL `workflow_status`, `exam-ui-freeze-guard.test.ts` `9/9` PASS; `2` test DB integration tại `packages/db/tests/integration/database.integration.test.ts` ở trạng thái skipped).
- `pnpm --filter @shd/web build`: **PASS** (`11/11` static pages + dynamic APIs).
- `pnpm --filter @shd/admin build`: **PASS** (`7/7` static pages + dynamic APIs).

### 8.4. Kết quả Runtime Smoke Test (Post-`R1-HOTFIX`) trên `next start` Nối Neon DB (`SHD_RUNTIME_STAGE=demo`, `ALLOW_ADMIN_DEMO_LOGIN=false`)

1. **Auth thật, RBAC & Core Admin APIs (`M13` + `E2E-10` — PASS):**
   - `GET /api/v1/leads` & `GET /api/v1/settings` không cookie → **`401 Unauthorized`**.
   - `POST /api/auth/demo-login` khi `ALLOW_ADMIN_DEMO_LOGIN=false` → **`403 Forbidden`**.
   - `POST /api/auth/login` (`admin@shd.edu.vn`) → **`200`** + cookie `shd_admin_session`; `GET /api/auth/me` → **`200`** (`role: "admin"`).
   - `GET /api/v1/dashboard` (phiên `admin`) → **`200`**; `GET /api/v1/leads` (phiên `admin`) → **`200`** (`total: 1`).
   - `POST /api/auth/login` (`teacher@shd.edu.vn`) → **`200`**; `GET /api/v1/leads` → **`403 Forbidden`**; `GET /api/v1/students` → **`200`** (`4` hồ sơ, `phoneMasked: null` & `email: null` 100%); kết thúc đã gọi `POST /api/auth/logout` thu hồi sạch các phiên thử.
2. **`11/11` Trang `@shd/admin` (Phiên `admin` — ALL PASS HTTP `200`):**
   - `/` (**`200`**), `/catalog` (**`200`**), `/exams` (**`200`**), `/exams/reviews` (**`200`**), `/lessons` (**`200`**), `/media` (**`200`**), `/students` (**`200`**), `/leads` (**`200`**), `/settings` (**`200`**), `/staff` (**`200`**), `/gift-codes` (**`200`**).
3. **Đồng bộ & Tuân thủ §5.1 trên `@shd/web` (PASS):**
   - `GET /api/v1/public/settings`: **`200`**, header `cache-control: no-store, no-cache, must-revalidate, max-age=0`, đủ `5` key (`homepageHeroConfig`, `topAnnouncementBar`, `floatingSupportBar`, `ctaBlocksConfig`, `navigationFooterConfig`).
   - `GET /api/v1/exams`: **`200`**, trả `37` đề `published`, `containsDraft: false`, `leaksGradingKeys: false`.
   - `GET /tai-khoan-pro`: **`200`**, không chứa `299.000`/`299000` hay `#shd-consult`, hiển thị nội dung phi thương mại (`Miễn phí 100%`, `khoahoc.shdeducation.vn`).
