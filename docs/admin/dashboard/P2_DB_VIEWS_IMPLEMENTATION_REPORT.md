# Báo cáo Thực thi `P2-DB-VIEWS` & `P2-DB-TEST` — Migration `0044`, Kiểm thử DB Cô lập & Acceptance Gate

- **Commit Baseline `P2-01` (local commit độc lập, chưa push):** `3ea1a57034098d9a0e36c90e7026e77b23ca3e8d`
- **Trạng thái hiện tại:**
  - **`P2-DB-VIEWS` (`0044`) + `P2-DB-TEST` trên Isolated Docker `shd_test`:** **HOÀN TẤT KIỂM ĐỊNH KỸ THUẬT** (chưa commit `P2-DB-VIEWS`, chưa `git push`, chưa áp dụng lên Neon `DATABASE_URL`).
  - **Neon `DATABASE_URL` đang vận hành (`ep-long-fog-biki7jic-pooler / shd-tuhoctiengduc`):** **0% thay đổi** (nguyên trạng `0043`, `31 exams, 1678 questions, 1678 answer keys`, `52/52` bảng, `11/11` baseline views).
  - **Cổng Cắt chuyển `DATABASE_URL` sang Quyền Tối thiểu:**
    - **`@shd/admin` (`shd_staff_api`):** **Sẵn sàng** sau khi áp dụng `0044` (đã sửa lỗi đọc `learning_events` trực tiếp trong `students-service.ts`).
    - **`@shd/web` (`shd_app`):** **`BLOCKED`** cho cắt chuyển khỏi Owner do lỗi tồn lưu từ `0043` tại `apps/web/lib/server/lead-gate-service.ts:117-125` (chi tiết mục 4 bên dưới).
  - **Chưa triển khai `P2-02` → `P2-07` / Phase 3**, chưa công nhận `Production Ready`.

---

## 1. Critical Review & Các Sửa đổi Trọng yếu Trong `P2-DB-TEST`

1. **Thu hẹp phạm vi `REVOKE` trong Migration `0044` (bảo toàn nghiệp vụ `shd_app` & `shd_worker`):**
   - Trong [0044_p2_db_security_views.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0044_p2_db_security_views.sql), giữ nguyên quyền nghiệp vụ từ `0002`:
     + `shd_app`: bảo toàn `INSERT ON learning_events` (cho Phase 3 event logging) và `SELECT ON visitors, attempt_audio_plays, attempt_entitlements` (được `GET /api/v1/attempts` dùng trực tiếp).
     + `shd_worker`: bảo toàn `SELECT, INSERT, UPDATE ON crm_inbound_events` (chặn `DELETE, TRUNCATE`).
   - Chặn `REVOKE ALL` trực tiếp trên 6 bảng nguồn đối với `PUBLIC`, `shd_staff_api`, `shd_readonly` và cấp `SELECT` trên cả **6 Security Barrier Views mới** (`WITH (security_barrier = true)`) cho `shd_staff_api` và `shd_readonly`.
   - Khớp rollback [0044_p2_db_security_views.down.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0044_p2_db_security_views.down.sql) khôi phục lại đúng `SELECT` của `shd_readonly` và xóa entry `0044_p2_db_security_views.sql` khỏi `__shd_migrations`.
2. **Xử lý quyền `CREATE ON SCHEMA public` của View Owner & bộ kiểm tra Drift:**
   - Thực thi thật qua `shd_migrator` trên PostgreSQL 16 phát hiện `ALTER VIEW ... OWNER TO shd_analytics_owner` yêu cầu `shd_analytics_owner` (`NOLOGIN`) có `USAGE, CREATE ON SCHEMA public`. Đã đồng bộ vào [bootstrap-roles.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/bootstrap-roles.mjs), [migrate.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/migrate.mjs), [01-init-databases-and-roles.sh](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/infra/postgres/init/01-init-databases-and-roles.sh) và giữ nguyên schema privilege khi rollback `0044.down.sql`.
   - Sửa kiểm tra `analyticsOwnerWrites` trong [check-drift.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-drift.mjs) và [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) lọc `t.table_type = 'BASE TABLE'` (tránh báo giả quyền chủ sở hữu trên chính `VIEW`).
3. **Vá truy vấn trực tiếp `learning_events` trong `@shd/admin` (`42501` fix):**
   - Chuyển `getStudentDetail()` tại [students-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/students-service.ts#L783-L809) từ `FROM learning_events le` sang đọc an toàn từ **`FROM v_staff_learning_event_analytics le`** và ánh xạ các trường allowlisted (`module`, `lessonType`, `skill`, `slug`, `examSlug`, `durationSec`) qua `jsonb_strip_nulls(jsonb_build_object(...))`; đồng bộ unit test [wp09-students.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/wp09-students.test.tsx#L229).
   - Bổ sung fallback `COALESCE(le.event_payload->>'examSlug', le.event_payload->>'slug', '')` vào view `v_staff_learning_event_analytics`.
4. **Dứt điểm Race Condition trong Bộ Test Vitest (`0` chỉnh sửa runtime `apps/web`):**
   - Sửa [media-stream-protection.test.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/tests/media-stream-protection.test.ts) tạo thư mục fixture âm thanh tạm trong **`os.tmpdir()`** (`fs.mkdtempSync`), mock `process.cwd()` trước dynamic import `route.ts` và dọn sạch trong `afterAll` — không tạo/xóa `apps/web/public/audio/test-fixtures` khi `wp03-env-hygiene.test.ts` chạy song song.
   - Đã chạy `pnpm test` **3 lần liên tiếp**: cả 3 lần đạt `45 passed | 1 skipped (46)` · `268 passed | 2 skipped (270)`, `0` flakiness.

---

## 2. Kết quả Kiểm định Cô lập trên Docker Postgres `shd_test`

1. **Kiểm tra cô lập (`127.0.0.1:5432/shd_test` vs Neon `ep-long-fog-biki7jic-pooler/shd-tuhoctiengduc`):** Xác nhận qua kiểm tra ban đầu `learners=0, leads=0` (`0%` PII Production), reset `public` schema trên `shd_test` qua [setup-test-db.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/setup-test-db.mjs).
2. **Baseline `0043` trước `0044`:**
   - Áp dụng `0000`–`0043` (`45` migrations), nạp `8` đề / `298` câu / `298` answer keys tổng hợp (`--baseline-8`), `verify-roles.mjs --test` (`13/13` roles PASS), `check-drift.mjs --test` (`52/52` bảng, `11/11` views, `INV-34 PASS`, `INV-40 PASS`), và **`SHD_RUN_DB_INTEGRATION=1`** đạt **`2/2 PASS`**.
3. **Migration `0044`, Rollback `0044.down.sql` & Re-apply:**
   - Áp dụng `0044` bằng `shd_migrator`: `check-drift.mjs --test --require-0044` đạt **`17/17` views**, `52/52` bảng, `INV-34 PASS`, `INV-40 PASS`, `P2-DB-VIEWS PASS`.
   - `verify-p2-db-views.mjs --with-rollback-reapply` PASS 100% trên 5 nhóm role `LOGIN` (`shd_staff_api`, `shd_readonly`, `PUBLIC`, `shd_app`, `shd_worker`).
   - Rollback độc lập bằng `0044_p2_db_security_views.down.sql` đưa `__shd_migrations` về đúng `45` dòng (`0043`), `check-drift.mjs --test` xác nhận sạch về `11/11` views; sau đó Re-apply `0044` qua `scripts/migrate.mjs --test`, xác nhận lại `verify-p2-db-views.mjs`, `check-drift.mjs --test --require-0044` và `SHD_RUN_DB_INTEGRATION=1` (**`2/2 PASS`**).
4. **Kiểm thử Ứng dụng Thực bằng Tài khoản `LOGIN` Quyền Tối thiểu ([verify-p2-runtime-flows.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-runtime-flows.mjs)):**
   - Tài khoản `LOGIN` tạm (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) kế thừa riêng `shd_staff_api`, `shd_app`, `shd_worker`; kiểm tra 16 query song song trên `pg.Pool` xác nhận đúng `current_user`/`session_user`, không rò rỉ quyền.
   - `@shd/web` (`next start` với `shd_app` + `shd_worker`): pass tạo visitor, bắt đầu thi, `GET /api/v1/attempts`, lưu đáp án, đọc `attempt_audio_plays`, `INSERT learning_events`, nộp bài & chấm điểm Worker, Lead Gate, OTP verify (`consentShdEducation=true`), unlock giải thích chi tiết (`200 OK`) và Playwright Web smoke (`/, /de-thi, /hoc-tap`).
   - `@shd/admin` (`next start` với `shd_staff_api`, `ALLOW_ADMIN_DEMO_LOGIN=false`): pass `401` unauth, login/logout `5` vai trò, `25` request đồng thời đa vai trò (`teacher` luôn `conversion === null`), `auditor` nhận `403` khi ghi, `100%` endpoint API và `12` route UI trên Playwright Chromium (`200 OK`, `0` lỗi `42501`), `/students/[id]` hiển thị event `diktat_completed` qua `v_staff_learning_event_analytics`, và khớp `SQL → API → UI`.

---

## 3. Danh sách KPI Được Gỡ Blocker Quyền DB (`0044`) vs KPI Vẫn `N/A` / `PARTIAL`

| View mới trong `0044` | KPI được gỡ blocker quyền DB (`42501`) | Trạng thái giá trị thực tế hiện tại |
| :--- | :--- | :--- |
| `v_staff_visitor_analytics` | `LR-02`, `EN-10` | **Khả dụng với dữ liệu hiện hữu** (phạm vi visitor từng mở phiên trên DB) |
| `v_staff_learning_event_analytics` | `LR-06`, `EN-01`..`EN-03`, `EN-06`..`EN-08`, `GR-07` | **VIEW & quyền đã sẵn sàng**, giá trị thực tế vẫn là `N/A` cho tới Phase 3–4 (khi gắn producer ghi sự kiện học tập trên Web) |
| `v_staff_audio_usage_summary` | `EN-05` | **VIEW & quyền đã sẵn sàng**, phụ thuộc mức phủ ghi `attempt_audio_plays` ở Phase 3 |
| `v_staff_entitlement_summary` | `EN-09` | **Khả dụng ngay sau `0044`** |
| `v_staff_audit_summary` | `OP-04` (phần `audit_logs` cũ) | **Khả dụng ngay sau `0044`** |
| `v_staff_crm_event_summary` | `OP-03`, `GR-09` | **VIEW & quyền đã sẵn sàng**, vẫn giữ `N/A` cho tới R2 (`M09` One Center CRM thật) |

---

## 4. Lỗi Tồn lưu Phát hiện Trong Quá trình Kiểm thử `LOGIN` (Minh bạch, Không che giấu)

1. **Blocker từ `0043` ngăn cắt chuyển `@shd/web` sang `shd_app` (`CRITICAL — CẦN SỬA Ở WORK PACKAGE RIÊNG TRƯỚC CUTOVER WEB`):**
   - Trong [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L117-L125), khi người dùng chọn `consentShdCareer = true`, hàm `recordConsent()` truy vấn trực tiếp `FROM learners l ... EXISTS (SELECT 1 FROM guardians g ...)`.
   - Do `0043_db_least_privilege_inv40.sql` đã thu hồi `SELECT` trên `learners` & `guardians` khỏi `shd_app`, kết nối `@shd/web` chạy bằng `shd_app` gặp **`HTTP 500` (`42501 permission denied for table learners`)** tại `POST /api/v1/attempts/[id]/otp/verify` khi `consentShdCareer = true` (trước đây bị che lấp vì Neon `DATABASE_URL` dùng Owner).
   - **Hướng khắc phục đề xuất:** Bổ sung `SECURITY DEFINER` RPC (ví dụ `can_grant_career_consent(p_token_hash, p_learner_id)`) thuộc `shd_auth_admin` và cập nhật `lead-gate-service.ts` gọi RPC đó trước khi cắt chuyển `DATABASE_URL` của `@shd/web`.
2. **Lỗi tồn lưu trong `0003` SQL Function `start_audio_play()` (chưa được Web gọi):**
   - Trong `packages/db/drizzle/0003_security_definer_functions.sql:251-271`, khi chưa có bản ghi trong `attempt_audio_plays`, `SELECT INTO v_cur_play_count` gán `NULL`, dẫn tới `v_cur_play_count := NULL + 1` vi phạm `NOT NULL` trên cột `play_count`. Hiện `@shd/web` stream audio qua `/api/v1/media/stream` nên chưa gọi hàm này; cần vá `COALESCE(v_cur_play_count, 0) + 1` trước khi bật tracking `start_audio_play` ở Phase 3.
3. **2 `integration` tests mặc định skip khi không có env `SHD_RUN_DB_INTEGRATION=1`:**
   - Trong CI/máy chưa bật Docker Postgres, 2 test của `database.integration.test.ts` ở trạng thái skip; đã chạy thực tế thành công **`2/2 PASS`** trên `shd_test` khi cung cấp `TEST_DATABASE_URL` + `DATABASE_URL` (`shd_app` cục bộ).

Chi tiết bảng đối chiếu 16/16 tiêu chí nghiệm thu xem tại [P2_DB_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_TEST_EVIDENCE.md) và hướng dẫn dựng môi trường kiểm thử tại [TEST_ENVIRONMENT_SETUP.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/TEST_ENVIRONMENT_SETUP.md).
