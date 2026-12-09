# P2-DB-VIEWS — Thiết kế Security Barrier Views & Least-Privilege (`DESIGN ONLY`)

> [!IMPORTANT]
> **Trạng thái tài liệu:** **CHỈ THIẾT KẾ (DESIGN ONLY)**.
> Tuyệt đối **KHÔNG** tạo file migration trong `packages/db/drizzle/`, **KHÔNG** chạy `ALTER / CREATE / GRANT` lên Neon DB trong đợt `P2-01`. Việc triển khai Migration `0044` chỉ thực hiện sau khi Product Owner phê duyệt `P2-DB-VIEWS`.

---

## 1. Bối cảnh & Nguyên tắc Kiến trúc Bảo mật

Trong Phase 1 (`3af60d2d`) và đợt rà soát `P2-01`, kiểm định thực tế bằng `BEGIN; SET LOCAL ROLE shd_staff_api; ... ROLLBACK;` trên Neon PostgreSQL cho thấy:

1. Toàn bộ truy vấn của **Phase 1** và **`P2-01` (5 Role Centers)** hoạt động hoàn toàn sạch dưới quyền ít đặc quyền **`shd_staff_api`** (tuân thủ `INV-34` Zero-Direct-Write trên 14 bảng bảo mật và `INV-40` cấm `SELECT` trực tiếp trên `learners` / `guardians` thông qua Security Barrier View `v_staff_learners` từ `0043`).
2. Tuy nhiên, có **6 bảng** phục vụ Phase 2–4 đang bị chặn `42501 permission denied for table ...` dưới vai trò `shd_staff_api`:
   - `visitors`
   - `learning_events`
   - `attempt_audio_plays`
   - `attempt_entitlements`
   - `audit_logs`
   - `crm_inbound_events`
3. Hiện tại môi trường local và Vercel Demo đang dùng chuỗi kết nối **DB Owner** nên các bảng trên vô tình có thể đọc được nếu gọi trực tiếp — điều này **KHÔNG ĐƯỢC PHÉP** ở môi trường Staging/Production.

### Nguyên tắc Thiết kế Bắt buộc (Privacy-by-Design)
- **KHÔNG cấp `GRANT SELECT` trực tiếp trên 6 bảng gốc cho `shd_staff_api`** (ngay cả các bảng bề ngoài ít nhạy cảm) để tránh lộ hash phiên/IP, User-Agent, JSONB thô chưa kiểm soát key PII hoặc ghi chú tự do.
- Áp dụng thống nhất mẫu **Security Barrier View (`WITH (security_barrier = true)`)** sở hữu bởi **`shd_auth_admin`** (giống chuẩn `v_staff_learners` ở Migration `0043`), kèm thu hồi tường minh quyền truy cập bảng gốc từ `shd_staff_api`, `shd_app`, `shd_worker` và `PUBLIC`.
- Duy trì phân tách **App RBAC (`@shd/admin`)** trên tầng API/UI: ngay cả khi DB view đã loại bỏ PII/hash, tầng ứng dụng vẫn lọc chặt theo `admin`, `teacher`, `advisor`, `dpo`, `auditor`.

---

## 2. Phân tích Rủi ro & Thiết kế 6 Security Barrier Views

### 2.1. Tổng quan Lý do Từ chối `SELECT` Trực tiếp

| Bảng gốc | Cột rủi ro cao phải loại bỏ | Hậu quả nếu cấp `SELECT` trực tiếp |
| :--- | :--- | :--- |
| `visitors` | `visitor_token_hash`, `user_agent`, `ip_hash` | Cho phép tương quan danh tính thiết bị (browser fingerprinting), theo dõi chéo phiên giữa học viên ẩn danh và địa chỉ IP băm. |
| `learning_events` | `event_payload` (JSONB mở hoàn toàn) | Producer web có thể ghi thừa khóa không lường trước (referral email, query string chứa SĐT/token); dashboard chỉ cần tập cột allowlist đã trích lọc an toàn. |
| `attempt_audio_plays` | `current_session_token_hash` | Lộ hash token phiên đang phát audio của thí sinh phòng thi, có nguy cơ đối chiếu phiên chéo. |
| `attempt_entitlements` | Quyền mở khóa gắn `attempt_id` trực tiếp không qua tầng lọc | Dù ít PII hơn, chuẩn hóa qua view tổng hợp kèm `exam_id` ngăn truy vấn chéo tới dữ liệu thí sinh ngoài phạm vi thống kê. |
| `audit_logs` | `ip_hash`, `details` (text tự do) | `ip_hash` cho phép truy vết nhân sự/IP; cột `details` tự do có nguy cơ chứa chuỗi nhạy cảm cũ. |
| `crm_inbound_events` | `payload` (JSONB webhook từ One Center CRM) | Payload webhook đối tác ngoài thường chứa họ tên, SĐT, email hoặc mã hợp đồng thô của khách hàng. |

---

### 2.2. Ma trận Ánh xạ Bảo mật Toàn diện (`KPI → View → Bảng → Quyền`)

| KPI ID (Phase 2–4) | Security Barrier View | Bảng nguồn | Cột an toàn được xuất | Cột nhạy cảm bị loại bỏ | DB Role đọc | App Role được phép | Rủi ro bảo mật / Cách kiểm soát |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `LR-02`, `EN-10` | `v_staff_visitor_analytics` | `visitors` | `id`, `first_seen_at`, `last_active_at`, `first_seen_day_vn`, `last_active_day_vn` | `visitor_token_hash`, `user_agent`, `ip_hash` | `shd_staff_api` | `admin`, `advisor`, `dpo`, `auditor` *(ẩn với `teacher`)* | Loại bỏ 100% fingerprint thiết bị và IP hash; chỉ đếm visitor duy nhất và retention window theo GMT+7. |
| `LR-06`, `EN-01`, `EN-02`, `EN-03`, `EN-06`, `EN-07`, `EN-08`, `GR-07` | `v_staff_learning_event_analytics` | `learning_events` | `id`, `attempt_id`, `visitor_id`, `event_name`, `created_at`, `module_key`, `lesson_type`, `skill_code`, `exam_slug`, `duration_sec` | Raw `event_payload` JSONB (toàn bộ payload chưa lọc), bất kỳ trường email/phone/token tiềm ẩn | `shd_staff_api` | `admin`, `teacher` *(chỉ `EN-*`/`CT-*` ẩn danh)*, `auditor`; `advisor`/`dpo` chỉ nhận aggregate | Whitelist tường minh 4 key phân tích từ `event_payload`; cast an toàn kiểu số cho `duration_sec` tránh lỗi SQL nếu JSON lệch định dạng. |
| `EN-05` | `v_staff_audio_usage_summary` | `attempt_audio_plays` | `id`, `attempt_id`, `stimulus_id`, `play_count`, `expires_at` | `current_session_token_hash` | `shd_staff_api` | `admin`, `teacher`, `auditor` | Không lộ hash session token đang giữ lock phát audio phòng thi; đủ để tính tổng lượt nghe & độ phủ audio. |
| `EN-09` | `v_staff_entitlement_summary` | `attempt_entitlements`, `exam_attempts`, `exam_versions` | `id`, `attempt_id`, `exam_id`, `full_solution_unlocked`, `unlocked_at` | Toàn bộ hash visitor/session, không nối bảng PII `learners` | `shd_staff_api` | `admin`, `teacher`, `advisor`, `auditor` | Phục vụ tính tỷ lệ mở khóa giải thích chi tiết theo đề thi mà không cần đọc bảng `exam_attempts` + `learners` kết hợp trực tiếp. |
| `OP-04` | `v_staff_audit_summary` | `audit_logs`, `staff_users` | `id`, `staff_user_id`, `staff_role_bucket`, `action`, `target_entity`, `target_entity_id`, `created_at` | `ip_hash`, `details` (text tự do), `email`/`password_hash` | `shd_staff_api` | `admin`, `dpo`, `auditor` *(chặn 100% với `teacher`, `advisor`)* | Ẩn IP nhân sự và text tự do `details`; kết hợp với `admin_audit_logs` (chỉ hiển thị bản ghi hành động, không lộ SĐT thô). |
| `OP-03`, `GR-09` | `v_staff_crm_event_summary` | `crm_inbound_events` | `id`, `external_event_id`, `event_type`, `processed`, `received_at`, `payload_status` | Raw `payload` JSONB (chứa PII đối tác CRM), tên/SĐT khách | `shd_staff_api` | `admin`, `advisor` *(tổng hợp)*, `auditor` *(ẩn với `teacher`)* | Chỉ trích xuất duy nhất `payload->>'status'` dạng ngắn để đếm thành công/thất bại đồng bộ từ One Center CRM. |

> [!NOTE]
> **Phụ lục mở rộng tùy chọn cho `M08` & `P2-05`:**
> Migration `0041` bổ sung 6 cột lifecycle trên `leads` (`lifecycle_group`, `lifecycle_tier`, `expected_graduation_year`, `has_relatives_in_germany`, `tier_updated_at`, `marketing_opt_out_at`). View `v_masked_leads` (tạo ở `0005`) hiện chưa xuất 6 cột này; có thể bổ sung view mới `v_staff_lead_lifecycle_analytics` (tránh `CREATE OR REPLACE VIEW v_masked_leads` làm đổi thứ tự cột gây lỗi Postgres `42P16`) để thống nhất đọc phân tích Lead hoàn toàn qua view.

---

## 3. Bản nháp SQL Migration `0044_p2_db_security_views.sql` (`CHƯA ÁP DỤNG`)

> [!WARNING]
> Đoạn SQL dưới đây là **bản thiết kế để kiểm duyệt trước khi tạo file migration**. Tuyệt đối giữ nguyên **0 chỉnh sửa** trên `0000`–`0043` và bảo toàn `INV-34` (Zero-Direct-Write trên 14 bảng bảo mật) và `INV-40` (cấm `SELECT` trên `learners` / `guardians`).

```sql
-- DRAFT ONLY — CHƯA TẠO FILE MIGRATION VÀ CHƯA CHẠY LÊN NEON DB
-- Migration: 0044_p2_db_security_views.sql
-- P2-DB-VIEWS: Tạo 6 Security Barrier Views theo Privacy-by-Design cho shd_staff_api,
-- thu hồi SELECT trực tiếp trên 6 bảng gốc chứa hash/JSONB nhạy cảm.

-- 1. Bảo đảm owner chung (shd_auth_admin) có quyền SELECT chỉ-đọc trên 6 bảng nguồn
GRANT SELECT ON TABLE
  "visitors",
  "learning_events",
  "attempt_audio_plays",
  "attempt_entitlements",
  "audit_logs",
  "crm_inbound_events"
TO shd_auth_admin;

--> statement-breakpoint

-- 2. Thu hồi SELECT trực tiếp trên 6 bảng nhạy cảm khỏi role ứng dụng runtime (nếu từng được cấp)
REVOKE SELECT ON TABLE
  "visitors",
  "learning_events",
  "attempt_audio_plays",
  "attempt_entitlements",
  "audit_logs",
  "crm_inbound_events"
FROM shd_staff_api, shd_app, shd_worker, PUBLIC;

--> statement-breakpoint

-- 3. View 1: v_staff_visitor_analytics (cắt visitor_token_hash, user_agent, ip_hash)
CREATE OR REPLACE VIEW "v_staff_visitor_analytics" WITH (security_barrier = true) AS
SELECT
  v.id AS visitor_id,
  v.first_seen_at,
  v.last_active_at,
  (v.first_seen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS first_seen_day_vn,
  (v.last_active_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS last_active_day_vn
FROM visitors v;

ALTER VIEW "v_staff_visitor_analytics" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_visitor_analytics" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_visitor_analytics" TO shd_staff_api;

--> statement-breakpoint

-- 4. View 2: v_staff_learning_event_analytics (chỉ allowlist cột an toàn từ event_payload JSONB)
CREATE OR REPLACE VIEW "v_staff_learning_event_analytics" WITH (security_barrier = true) AS
SELECT
  le.id,
  le.attempt_id,
  le.visitor_id,
  le.event_name,
  le.created_at,
  NULLIF(left(COALESCE(le.event_payload->>'module', ''), 64), '') AS module_key,
  NULLIF(left(COALESCE(le.event_payload->>'lessonType', ''), 32), '') AS lesson_type,
  NULLIF(left(COALESCE(le.event_payload->>'skill', ''), 32), '') AS skill_code,
  NULLIF(left(COALESCE(le.event_payload->>'examSlug', ''), 128), '') AS exam_slug,
  CASE
    WHEN (le.event_payload->>'durationSec') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
      THEN (le.event_payload->>'durationSec')::numeric(10, 2)
    ELSE NULL
  END AS duration_sec
FROM learning_events le;

ALTER VIEW "v_staff_learning_event_analytics" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO shd_staff_api;

--> statement-breakpoint

-- 5. View 3: v_staff_audio_usage_summary (cắt current_session_token_hash)
CREATE OR REPLACE VIEW "v_staff_audio_usage_summary" WITH (security_barrier = true) AS
SELECT
  aap.id,
  aap.attempt_id,
  aap.stimulus_id,
  aap.play_count,
  aap.expires_at
FROM attempt_audio_plays aap;

ALTER VIEW "v_staff_audio_usage_summary" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_audio_usage_summary" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_audio_usage_summary" TO shd_staff_api;

--> statement-breakpoint

-- 6. View 4: v_staff_entitlement_summary (gắn exam_id an toàn, zero PII)
CREATE OR REPLACE VIEW "v_staff_entitlement_summary" WITH (security_barrier = true) AS
SELECT
  ae.id,
  ae.attempt_id,
  ev.exam_id,
  ae.full_solution_unlocked,
  ae.unlocked_at
FROM attempt_entitlements ae
JOIN exam_attempts ea ON ea.id = ae.attempt_id
JOIN exam_versions ev ON ev.id = ea.version_id;

ALTER VIEW "v_staff_entitlement_summary" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_entitlement_summary" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_entitlement_summary" TO shd_staff_api;

--> statement-breakpoint

-- 7. View 5: v_staff_audit_summary (cắt ip_hash và details tự do)
CREATE OR REPLACE VIEW "v_staff_audit_summary" WITH (security_barrier = true) AS
SELECT
  al.id,
  al.staff_user_id,
  COALESCE(su.role, 'system') AS staff_role_bucket,
  al.action,
  al.target_entity,
  al.target_entity_id,
  al.created_at
FROM audit_logs al
LEFT JOIN staff_users su ON su.id = al.staff_user_id;

ALTER VIEW "v_staff_audit_summary" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_audit_summary" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_audit_summary" TO shd_staff_api;

--> statement-breakpoint

-- 8. View 6: v_staff_crm_event_summary (cắt toàn bộ payload JSONB thô từ webhook CRM)
CREATE OR REPLACE VIEW "v_staff_crm_event_summary" WITH (security_barrier = true) AS
SELECT
  cie.id,
  cie.external_event_id,
  cie.event_type,
  cie.processed,
  cie.received_at,
  NULLIF(left(COALESCE(cie.payload->>'status', ''), 32), '') AS payload_status
FROM crm_inbound_events cie;

ALTER VIEW "v_staff_crm_event_summary" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_crm_event_summary" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_crm_event_summary" TO shd_staff_api;
```

### 3.1. Phương án Rollback Migration `0044` (An toàn, Không mất dữ liệu)

```sql
-- Rollback cho Migration 0044 (chỉ xóa 6 views mới; không tác động dữ liệu bảng gốc)
DROP VIEW IF EXISTS "v_staff_crm_event_summary";
DROP VIEW IF EXISTS "v_staff_audit_summary";
DROP VIEW IF EXISTS "v_staff_entitlement_summary";
DROP VIEW IF EXISTS "v_staff_audio_usage_summary";
DROP VIEW IF EXISTS "v_staff_learning_event_analytics";
DROP VIEW IF EXISTS "v_staff_visitor_analytics";
```

> Khi triển khai `0044`, đồng thời cập nhật danh sách `EXPECTED_VIEWS` trong [scripts/check-drift.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-drift.mjs) từ `11` views lên `17` views và chạy `node scripts/check-drift.mjs` xác nhận Exit `0`.

---

## 4. Kịch bản Kiểm định Phân quyền (Positive & Negative Tests)

Sau khi áp dụng `0044` lên Neon DB trong tương lai, bắt buộc chạy hai nhóm kiểm định sau trong `BEGIN; SET LOCAL ROLE ...; ... ROLLBACK;`:

### 4.1. Positive Grant Tests (`shd_staff_api` ĐƯỢC PHÉP đọc 6 Views mới)
```sql
BEGIN;
SET LOCAL ROLE shd_staff_api;
SELECT COUNT(*) FROM v_staff_visitor_analytics;
SELECT COUNT(*) FROM v_staff_learning_event_analytics;
SELECT COUNT(*) FROM v_staff_audio_usage_summary;
SELECT COUNT(*) FROM v_staff_entitlement_summary;
SELECT COUNT(*) FROM v_staff_audit_summary;
SELECT COUNT(*) FROM v_staff_crm_event_summary;
ROLLBACK;
-- Kỳ vọng: cả 6 câu SELECT đều thành công (0 lỗi 42501).
```

### 4.2. Negative Privilege Tests (Cấm đọc trực tiếp bảng gốc + Zero-Direct-Write + Column Sanitization)
1. **Direct Raw Table `SELECT` Rejection (`42501`):** Chạy `SELECT 1 FROM <table> LIMIT 1` dưới `SET LOCAL ROLE shd_staff_api` cho tất cả `8` bảng nhạy cảm:
   - `visitors`, `learning_events`, `attempt_audio_plays`, `attempt_entitlements`, `audit_logs`, `crm_inbound_events`, `learners`, `guardians`.
   - **Kỳ vọng:** 8/8 truy vấn đều trả lỗi SQLSTATE **`42501` (`permission denied for table ...`)**.
2. **Column Sanitization Check (`information_schema.columns`):** Kiểm tra 6 views mới không chứa bất kỳ cột nhạy cảm nào trong danh sách cấm:
   - `visitor_token_hash`, `ip_hash`, `user_agent`, `current_session_token_hash`, `event_payload`, `payload`, `details`, `phone_hash`, `phone_encrypted`, `email`, `full_name`.
   - **Kỳ vọng:** `0` cột trùng khớp.
3. **Zero-Direct-Write (`INV-34`) & `INV-40`:**
   - Kiểm tra `INSERT / UPDATE / DELETE` từ `shd_staff_api` và `shd_app` trên 6 views + `14` bảng `PROTECTED_TABLES` đều thất bại với `42501`.
   - Chạy `node scripts/check-drift.mjs` xác nhận `100% PASS`.

---

## 5. Kế hoạch Chuyển đổi `DATABASE_URL` Sang Non-Owner Role (`shd_staff_api`)

Mục tiêu: chấm dứt hoàn toàn việc runtime `@shd/admin` và `@shd/web` dùng tài khoản DB Owner (`neondb_owner` / `postgres`) trên mọi môi trường chạy thật.

### Bước 1 — Chuẩn bị Credential Role Tách biệt
1. Tạo / xoay mật khẩu cho hai role ứng dụng chuyên biệt trên Neon PostgreSQL (đã tồn tại vai trò trong hệ thống phân quyền `0038`–`0043`):
   - **Admin Runtime (`apps/admin`):** dùng role **`shd_staff_api`** (chỉ đọc views/bảng hợp lệ + thực thi `SECURITY DEFINER` RPCs).
   - **Student Web Runtime (`apps/web`):** dùng role **`shd_app`** / `shd_exam_api` (cô lập tuyệt đối khỏi `answer_keys`, `learners` write trực tiếp và bảng quản trị).
   - **Migrations / Drift Check (`scripts/migrate.mjs`, `verify-seed.mjs`, `check-drift.mjs`):** giữ biến riêng **`MIGRATOR_DATABASE_URL`** (chỉ chạy trong CI/CD hoặc bảo trì thủ công, KHÔNG cấu hình vào Vercel runtime env của ứng dụng).

### Bước 2 — Tiền kiểm trên Staging / Branch Neon trước khi Cắt chuyển
1. Áp dụng Migration `0044` qua `MIGRATOR_DATABASE_URL`.
2. Chạy `node scripts/check-drift.mjs` (đạt `17/17 views`, `INV-34 PASS`, `INV-40 PASS`).
3. Chạy bộ kiểm định `BEGIN; SET LOCAL ROLE shd_staff_api; ... ROLLBACK;` trên **100% truy vấn** của `apps/admin/lib/server/**` (Dashboard Phase 1–2, `/exams`, `/lessons`, `/media`, `/students`, `/leads`, `/settings`, `/staff`, `/gift-codes`) xác nhận `0` lỗi `42501`.
4. Chạy bộ kiểm định tương tự với `SET LOCAL ROLE shd_app` cho các endpoint của `apps/web`.

### Bước 3 — Cắt chuyển Môi trường Vercel & Kiểm chứng Khởi động lại
1. Trong Project Settings → Environment Variables trên Vercel:
   - Với project **`@shd/admin`** (`Production` và `Preview` Demo): cập nhật `DATABASE_URL` sang chuỗi kết nối role **`shd_staff_api`** (kèm `?sslmode=verify-full` hoặc `require` chuẩn Neon Pooler); **xóa** `MIGRATOR_DATABASE_URL` khỏi runtime app nếu có.
   - Với project **`@shd/web`**: cập nhật `DATABASE_URL` sang chuỗi kết nối role **`shd_app`**.
2. Kiểm tra tách biệt môi trường `Demo` vs `Production` đúng chuẩn `QH-02` ([SECURITY_DEPENDENCY_AUDIT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/SECURITY_DEPENDENCY_AUDIT.md)): DB Demo tách riêng DB Production, `ADMIN_SESSION_SECRET` và `PII_ENCRYPTION_KEY` độc lập ở từng môi trường.
3. Redeploy và chạy Runtime Smoke Test trực tiếp:
   - `GET /api/v1/dashboard` (`admin`, `teacher`, `advisor`, `dpo`, `auditor`) → `200 OK` với `database.status = 'connected'`.
   - Xác minh kết nối thực tế bằng `SELECT current_user;` trong truy vấn health nội bộ trả **`shd_staff_api`** (không phải `neondb_owner`).
   - Kiểm tra cả `11/11` route Admin (`/`, `/catalog`, `/exams`, `/exams/reviews`, `/lessons`, `/media`, `/students`, `/leads`, `/settings`, `/staff`, `/gift-codes`) trả `200 OK`.

### Bước 4 — Quy trình Rollback Nếu Có Sự cố Kết nối
- Nếu bất kỳ truy vấn mới phát sinh `42501` sau cắt chuyển (ví dụ thiếu `GRANT SELECT` trên view/cột phụ): giữ `DATABASE_URL = shd_staff_api`, bổ sung `GRANT SELECT` chỉ-đọc trong patch migration mới `0045_*.sql` thay vì hạ cấp bảo mật bằng DB Owner. Chỉ khôi phục tạm biến `DATABASE_URL` trong trường hợp khẩn cấp P0 tối đa khi sự cố chặn toàn bộ đăng nhập nhân sự và ghi nhận sự cố vào nhật ký vận hành.
