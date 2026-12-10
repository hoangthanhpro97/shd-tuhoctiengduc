# Ma trận Kiểm định Quyền `P2-DB-VIEWS` (Migration `0044`)

Tài liệu này tổng hợp:
1. **Critical Review 7 cột** đối với 6 bảng nguồn nhạy cảm (`visitors`, `learning_events`, `attempt_audio_plays`, `attempt_entitlements`, `audit_logs`, `crm_inbound_events`) trước khi áp dụng Migration `0044`.
2. **Thẩm định View Owner** (`shd_analytics_owner` vs `shd_auth_admin`).
3. **Ma trận Quyền Trước/Sau Migration `0044`** đã được kiểm chứng thực tế trên Database cô lập (`127.0.0.1:5432/shd_test`).

---

## 1. Critical Review — Ma trận Phân tích Quyền 6 Bảng Nguồn (Trước `0044`)

Kết quả rà soát toàn bộ `packages/db/drizzle/0000`–`0043`, `pg_proc`, `apps/web/**` và `apps/admin/**`:

| Source Table | Application / Service | Existing Operation | Existing Role | Required Permission | Proposed Permission (`0044`) | Regression Risk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`visitors`** *(Owner: `shd_attempt_mgr`)* | `@shd/web` `GET /api/v1/attempts` (`route.ts:108`) · `create_visitor()` (`0003`) · Anonymize (`0002`) · `@shd/admin` Analytics (`M01`) | `shd_app` `SELECT` (`0002:14`) qua `JOIN visitors v`; `create_visitor` (`SECURITY DEFINER`); `shd_privacy_admin` `UPDATE(visitor_token_hash, ip_hash, user_agent)`; `shd_readonly` `SELECT` (`0002:82`); `shd_staff_api` chưa có grant | `shd_app`, `shd_readonly`, `shd_attempt_mgr`, `shd_auth_admin`, `shd_grader`, `shd_privacy_admin` | `shd_app`: giữ `SELECT` cho `GET /api/v1/attempts`; ghi qua RPC `create_visitor`; `shd_staff_api` & `shd_readonly`: đọc qua `v_staff_visitor_analytics`; `PUBLIC`: không quyền | **Giữ nguyên** `SELECT` của `shd_app` (revoke ghi dư `I/U/D/T`); **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_worker`; cấp `SELECT` trên **`v_staff_visitor_analytics`** cho `shd_staff_api`, `shd_readonly` | **Thấp (0 regression):** Đã pass E2E `GET /api/v1/attempts` và `create_visitor` dưới `shd_app` LOGIN thật (`0` lỗi `42501`) |
| **`learning_events`** *(Owner: `shd_ledger_admin`)* | `@shd/web` Telemetry (Phase 3–4) · `@shd/admin` `getStudentDetail()` (`students-service.ts:790`) · Privacy anonymize (`0002`) | `shd_app` `INSERT` (`0002:33`, trigger `trg_learning_events_append_only` `SECURITY INVOKER`); `shd_readonly` `SELECT` (`0002:89`); `shd_privacy_admin` `UPDATE(event_payload)`; `students-service.ts:790` trước đó đọc thẳng `FROM learning_events le` (`42501` dưới `shd_staff_api`) | `shd_app`, `shd_readonly`, `shd_privacy_admin` | `shd_app`: **Bắt buộc giữ `INSERT`** (ghi event Phase 3); `shd_staff_api` & `shd_readonly`: đọc qua `v_staff_learning_event_analytics` (cắt raw JSONB) | **Bảo toàn** `INSERT ON learning_events TO shd_app` (`REVOKE SELECT/UPDATE/DELETE/TRUNCATE`); **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_worker`; sửa `students-service.ts:790` đọc từ **`v_staff_learning_event_analytics`** | **Thấp (0 regression):** Đã fix `students-service.ts:790`, test `INSERT` thật dưới `shd_app` LOGIN và test `GET /api/v1/students/[id]` thật dưới `shd_staff_api` LOGIN (`200 OK`) |
| **`attempt_audio_plays`** *(Owner: `shd_attempt_mgr`)* | `@shd/web` Audio stream/tracking (`start_audio_play` RPC `0003`) · `@shd/admin` (`EN-05`) | `shd_app` `SELECT` (`0002:18`) + `EXECUTE start_audio_play` (`SECURITY DEFINER`); `shd_readonly` `SELECT` (`0002:86`); lưu ý Web hiện stream qua `/api/v1/media/stream` và `start_audio_play()` chưa được gọi (`0003` có lỗi `NULL play_count`) | `shd_app`, `shd_readonly`, `shd_attempt_mgr`, `shd_grader` | `shd_app`: giữ `SELECT` baseline `0002` + RPC `EXECUTE`; `shd_staff_api` & `shd_readonly`: đọc qua `v_staff_audio_usage_summary` (cắt `current_session_token_hash`) | **Giữ nguyên** `SELECT` của `shd_app` (revoke ghi dư `I/U/D/T`); **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_worker`; cấp `SELECT` trên **`v_staff_audio_usage_summary`** cho `shd_staff_api`, `shd_readonly` | **Thấp (0 regression):** Đã test `shd_app` đọc `attempt_audio_plays` và `shd_staff_api`/`shd_readonly` đọc `v_staff_audio_usage_summary` |
| **`attempt_entitlements`** *(Owner: `shd_attempt_mgr`)* | `@shd/web` `unlock_full_solution` & `get_attempt_review` (`SECURITY DEFINER`) · `@shd/admin` (`EN-09`) | `shd_app` `SELECT` (`0002:19`) + RPC `unlock_full_solution`/`get_attempt_review` (`SECURITY DEFINER`); `shd_readonly` `SELECT` (`0002:87`); `shd_attempt_mgr` `SELECT, UPDATE`; `shd_grader` `SELECT` | `shd_app`, `shd_readonly`, `shd_attempt_mgr`, `shd_grader` | `shd_app`: giữ `SELECT` baseline `0002` + RPC `EXECUTE`; `shd_staff_api` & `shd_readonly`: đọc qua `v_staff_entitlement_summary` (gắn `exam_id`, zero PII) | **Giữ nguyên** `SELECT` của `shd_app` (revoke ghi dư `I/U/D/T`); **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_worker`; cấp `SELECT` trên **`v_staff_entitlement_summary`** cho `shd_staff_api`, `shd_readonly` | **Thấp (0 regression):** Đã test `POST /api/v1/attempts/[id]/unlock` thật dưới `shd_app` LOGIN (`200 OK`) |
| **`audit_logs`** *(Owner: `shd_privacy_admin`)* | Privacy/Data Request RPCs (`0003` `SECURITY DEFINER`, trigger `trg_audit_logs_append_only`) · `@shd/admin` (`OP-04` phần legacy) | `shd_privacy_admin` `INSERT`; `shd_readonly` `SELECT` (`0002:97`, lộ `ip_hash`, raw `details`); `shd_staff_api` dùng `admin_audit_logs` cho Admin CMS và chưa đọc được `audit_logs` | `shd_privacy_admin`, `shd_readonly` | Không runtime app nào ghi/đọc trực tiếp; `shd_staff_api` & `shd_readonly` đọc tóm tắt phi-PII qua `v_staff_audit_summary` | **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_app`, `shd_worker`; cấp `SELECT` trên **`v_staff_audit_summary`** cho `shd_staff_api`, `shd_readonly` | **Zero regression:** Toàn bộ luồng ghi `audit_logs` đi qua `SECURITY DEFINER` của `shd_privacy_admin` |
| **`crm_inbound_events`** *(Owner: `shd_auth_admin`)* | Integration Worker webhook ingestion (`M09` R2) · Privacy anonymize (`0002:137`) · `@shd/admin` (`OP-03`, `GR-09`) | **`shd_worker` có `SELECT, INSERT, UPDATE`** (`0002:73`); `shd_privacy_admin` `UPDATE(payload)`; `shd_readonly` `SELECT` (`0002:94`, lộ raw webhook `payload`) | `shd_worker`, `shd_readonly`, `shd_auth_admin`, `shd_privacy_admin` | `shd_worker`: **Bắt buộc giữ `SELECT, INSERT, UPDATE`** để xử lý webhook & idempotency (`external_event_id`); `shd_staff_api` & `shd_readonly`: đọc tóm tắt qua `v_staff_crm_event_summary` | **Bảo toàn** `SELECT, INSERT, UPDATE ON crm_inbound_events TO shd_worker` (`REVOKE DELETE, TRUNCATE`); **REVOKE ALL** từ `PUBLIC`, `shd_staff_api`, `shd_readonly`, `shd_app`; cấp `SELECT` trên **`v_staff_crm_event_summary`** cho `shd_staff_api`, `shd_readonly` | **Thấp (0 regression):** Đã verify `shd_worker` `LOGIN` thật thực thi `SELECT/INSERT/UPDATE` thành công và bị chặn `DELETE` (`42501`) |

> [!IMPORTANT]
> **Kết luận Critical Review (Lỗi đã sửa trước khi chạy `0044`):**
> Bản nháp `0044` ban đầu đã dùng `REVOKE ALL ... FROM PUBLIC, shd_staff_api, shd_app, shd_worker, shd_readonly` quá rộng — điều này sẽ làm gãy `GET /api/v1/attempts` (`shd_app` đọc `visitors`), Phase 3 telemetry (`shd_app` `INSERT ON learning_events`) và Worker webhook ingestion (`shd_worker` `SELECT/INSERT/UPDATE ON crm_inbound_events`). Migration `0044` đã được thu hẹp chính xác để **bảo toàn 100% quyền nghiệp vụ `shd_app` và `shd_worker`** trong khi vẫn chặn `42501` hoàn toàn đối với `shd_staff_api`, `shd_readonly` và `PUBLIC`.

---

## 2. Thẩm định View Owner: `shd_auth_admin` vs `shd_analytics_owner`

| Tiêu chí | `shd_auth_admin` *(Hiện hữu `0005`/`0043`)* | `shd_analytics_owner` *(Tạo mới trong `0044`)* |
| :--- | :--- | :--- |
| `rolsuper` / `rolbypassrls` / `rolcreaterole` / `rolcreatedb` / `rolcanlogin` | `false` / `false` / `false` / `false` / `false` (`NOLOGIN`) | `false` / `false` / `false` / `false` / `false` (`NOLOGIN`) |
| Quyền ghi (`INSERT/UPDATE/DELETE/TRUNCATE`) trên bảng | Có toàn quyền ghi trên **13 bảng PII/Lead/Auth/CRM** | **ZERO** trên mọi `BASE TABLE` (đã xác minh live `role_table_grants`) |
| Quyền `SELECT` trên bảng PII (`learners`, `guardians`) | Có full `SELECT` | **ZERO** (`42501`) |
| Quyền `SELECT` trên bảng nguồn P2 | Full-table `SELECT` | **Column-level `SELECT` tối thiểu** trên đúng 9 bảng (loại bỏ hash/IP/details/raw JSONB/password/email/name) |
| Quyền schema `public` | `USAGE, CREATE` | `USAGE` *(sau `0045`: `CREATE` chỉ tạm giữ ở `0044` để `shd_migrator` gọi `ALTER VIEW ... OWNER TO`, sau đó Migration `0045` thu hồi triệt để `CREATE` khỏi `shd_analytics_owner`; role là `NOLOGIN`, không `SUPERUSER`/`BYPASSRLS`)* |
| Kết luận lựa chọn | Giữ cho `v_masked_*` & `v_staff_learners` cũ (`0005`–`0043`) | **ĐƯỢC CHỌN sở hữu 6 Analytics Views mới trong `0044` (`USAGE`-only từ `0045`)** |

---

## 3. Ma trận Quyền Thực tế Sau Migration `0044` (Verified Live trên Docker `shd_test`)

| Đối tượng DB | `shd_staff_api` (LOGIN test) | `shd_readonly` (LOGIN test) | `PUBLIC` (ungranted LOGIN) | `shd_app` / `shd_worker` (LOGIN test) | Bằng chứng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`visitors`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `shd_app`: `SELECT` PASS · `shd_worker`: **`42501`** | [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) PASS |
| **`learning_events`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `shd_app`: `INSERT` PASS / `SELECT` **`42501`** · `shd_worker`: **`42501`** | Live `BEGIN...ROLLBACK` + Runtime E2E PASS |
| **`attempt_audio_plays`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `shd_app`: `SELECT` PASS · `shd_worker`: **`42501`** | [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) PASS |
| **`attempt_entitlements`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `shd_app`: `SELECT` PASS · `shd_worker`: **`42501`** | [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) PASS |
| **`audit_logs`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** cho cả `shd_app` & `shd_worker` | [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) PASS |
| **`crm_inbound_events`** (raw) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `shd_app`: **`42501`** · `shd_worker`: `SELECT/INSERT/UPDATE` PASS / `DELETE` **`42501`** | Live `BEGIN...ROLLBACK` PASS |
| **`learners` & `guardians`** (`INV-40`) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** (`0043`) | `INV-40 PASS` (`check-drift.mjs --test --require-0044`) |
| **`answer_keys`** (`INV-01`) | `0031` CMS (`SEC-06` R2) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** (`shd_app` & `shd_worker`) | `INV-01 PASS` + `database.integration.test.ts` `2/2 PASS` |
| **`14 PROTECTED_TABLES` ghi** (`INV-34`) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | `0` quyền `INSERT/UPDATE/DELETE` trực tiếp | `INV-34 PASS` (`check-drift.mjs`) |
| **`6 Security Barrier Views mới`** (`0044`) | **`SELECT` PASS (6/6)** | **`SELECT` PASS (6/6)** | **`42501` DENIED (6/6)** | **`42501` DENIED (6/6)** cho cả `shd_app` & `shd_worker` | Live `verify-p2-db-views.mjs --with-rollback-reapply` PASS |
| `SET ROLE shd_migrator` (leo thang) | **`42501` DENIED** | **`42501` DENIED** | **`42501` DENIED** | Non-member | Negative escalation checks PASS |

> [!NOTE]
> **Bổ sung sau `P2-DB-HOTFIX` (Migration `0045` trên Docker `shd_test`):**
> - Thêm RPC `SECURITY DEFINER` `check_learner_career_consent_eligibility(varchar, uuid, uuid)` (`OWNER TO shd_auth_admin`, chỉ cấp `EXECUTE` cho `shd_app`, `0` PII) thay thế truy vấn trực tiếp `learners`/`guardians` trong `lead-gate-service.ts`.
> - Cấp bổ sung duy nhất `SELECT (total_attempts_count) ON leads` cho role nội bộ `NOLOGIN` `shd_attempt_mgr` để sửa lỗi `42501` khi `start_attempt()` tăng bộ đếm lượt thi cho visitor quay lại.
> - Thu hồi `CREATE ON SCHEMA public` khỏi `shd_analytics_owner` (`USAGE` only). Chi tiết 10 kịch bản & test concurrency xem [P2_DB_HOTFIX_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_HOTFIX_TEST_EVIDENCE.md).

---

## 4. Chi tiết Cột Xuất & Cột Nhạy cảm Bị Cắt bỏ Trong 6 Views (`0044`)

| View (`security_barrier = true`) | Bảng nguồn | Cột công khai an toàn | Cột nhạy cảm bị loại bỏ tuyệt đối |
| :--- | :--- | :--- | :--- |
| `v_staff_visitor_analytics` | `visitors` | `visitor_id`, `first_seen_at`, `last_active_at`, `first_seen_day_vn`, `last_active_day_vn` | `visitor_token_hash`, `user_agent`, `ip_hash` |
| `v_staff_learning_event_analytics` | `learning_events` | `id`, `attempt_id`, `visitor_id`, `event_name`, `created_at`, `module_key`, `lesson_type`, `skill_code`, `exam_slug`, `duration_sec` | Raw `event_payload` JSONB |
| `v_staff_audio_usage_summary` | `attempt_audio_plays` | `id`, `attempt_id`, `stimulus_id`, `play_count`, `expires_at` | `current_session_token_hash` |
| `v_staff_entitlement_summary` | `attempt_entitlements`, `exam_attempts`, `exam_versions` | `id`, `attempt_id`, `exam_id`, `full_solution_unlocked`, `unlocked_at` | `learner_id`, `visitor_id`, mọi hash/PII |
| `v_staff_audit_summary` | `audit_logs`, `staff_users` | `id`, `staff_user_id`, `staff_role_bucket`, `action`, `target_entity`, `target_entity_id`, `created_at` | `ip_hash`, `details`, `staff_users.email`, `staff_users.full_name`, `staff_users.password_hash` |
| `v_staff_crm_event_summary` | `crm_inbound_events` | `id`, `external_event_id`, `event_type`, `processed`, `received_at`, `payload_status` | Raw `payload` JSONB webhook đối tác |
