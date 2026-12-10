# Báo cáo Thực thi `P2-DB-HOTFIX` (Final DB Infra Round — Migration `0045`)

- **Phạm vi hoàn tất trong đợt này:**
  1. Đẩy nhánh giao diện `Phase 1 + P2-01` lên GitHub/Vercel (`origin/main` = `3ea1a57034098d9a0e36c90e7026e77b23ca3e8d`).
  2. Đóng gói local commit độc lập cho `P2-DB-VIEWS` (`0044`) tại `8ad8c2b329f83a58fd09ed9dea39065b079d955f` (**chưa `git push`**).
  3. Triển khai & kiểm chứng toàn diện **`P2-DB-HOTFIX` (Migration `0045_p2_db_hotfixes.sql`)** trên **Database PostgreSQL 16 Docker cô lập (`127.0.0.1:5432/shd_test`)**, **chưa commit `0045`**, **chưa `git push`**, và **0% chạm Neon DB đang vận hành** (`ep-long-fog-biki7jic-pooler/shd-tuhoctiengduc` vẫn nguyên trạng tại `0043`).
- **Trạng thái nghiệm thu kỹ thuật:** Đạt kiểm định kỹ thuật trên Docker `shd_test` (chưa áp dụng `0044`/`0045` lên Neon vận hành; chưa đánh dấu `Production Ready` cho tới khi Product Owner phê duyệt).

---

## 1. Mốc Git & Phạm vi Bảo toàn

| Thành phần | Commit Hash / Trạng thái | Ghi chú kiểm soát |
| :--- | :--- | :--- |
| **`origin/main` (Vercel Web + Admin UI)** | `3ea1a57034098d9a0e36c90e7026e77b23ca3e8d` | Chỉ đẩy `Phase 1 + P2-01` (`apps/admin/**`, `docs/admin/dashboard/**`, `scripts/verify-p2-01-rbac-parity.mjs`); `0` thay đổi `0044`/`apps/web`/`packages/**` |
| **Local `HEAD` (`P2-DB-VIEWS` `0044`)** | `8ad8c2b329f83a58fd09ed9dea39065b079d955f` | Commit cục bộ riêng (không push) cho `0044` + `shd_analytics_owner` + test harness Docker |
| **Working tree (`P2-DB-HOTFIX` `0045`)** | Chưa commit / chưa push | Chờ Product Owner kiểm tra báo cáo trước khi chốt commit & áp dụng cutover |
| **7 tệp phòng thi đóng băng (`apps/web`)** | Nguyên vẹn (`0` sửa đổi) | `apps/web/tests/exam-ui-freeze-guard.test.ts` đạt `9/9 PASS` |
| **Migrations cũ `0000`–`0044`** | Nguyên vẹn (`0` sửa đổi) | Chỉ bổ sung additive-only [0045_p2_db_hotfixes.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0045_p2_db_hotfixes.sql) & rollback [0045_p2_db_hotfixes.down.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0045_p2_db_hotfixes.down.sql) |
| **Live Neon `DATABASE_URL`** | Nguyên trạng `0043` | `verify-seed.mjs`: `31 exams, 1678 questions, 1678 answer keys`; `check-drift.mjs`: `52/52` bảng, `11/11` baseline views |

---

## 2. Chi tiết Các Hạng mục Kỹ thuật Trong Migration `0045`

### 2.1 Hotfix 01 — Khắc phục HTTP 500 Career Consent Dưới `shd_app` + Lỗi Returning-Visitor `start_attempt()`
1. **RPC `SECURITY DEFINER` mới — `public.check_learner_career_consent_eligibility(varchar, uuid, uuid)`:**
   - Thuộc sở hữu `shd_auth_admin`, thiết lập `SET search_path = pg_catalog, public`, tham chiếu tường minh schema `public.*`, `REVOKE ALL ... FROM PUBLIC`, chỉ `GRANT EXECUTE` cho `shd_app`.
   - Kiểm tra chặt quyền sở hữu `visitor` → `learner` → `exam_attempts` (`SQLSTATE 28000` nếu thiếu visitor, `42501` nếu giả mạo/sai visitor hoặc lệch `learner_id` với `attempt_id`).
   - Chỉ trả về trường boolean & FK tối thiểu `{ eligible, isUnder18, guardianApproved, approvedGuardianId, consentRevoked, marketingOptedOut }` (**0 PII**; dùng `COALESCE` để tránh lỗi logic 3 giá trị `NULL` của SQL).
   - **Tuyệt đối không cấp `SELECT`** trực tiếp trên `learners` hoặc `guardians` cho `shd_app` (đã verify `42501`).
2. **Gia cố `public.record_consent(...)`:**
   - Ngăn ghi mới `shd_career = 'granted'` (`SQLSTATE 22000`) nếu hành động `shd_career` gần nhất là `'revoked'` hoặc `leads.marketing_opt_out_at IS NOT NULL`, đồng thời vẫn kiểm tra bắt buộc `approved` guardian khi `is_under_18 = true`.
3. **Cập nhật [lead-gate-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/lead-gate-service.ts#L115-L132):**
   - Gỡ bỏ hoàn toàn truy vấn trực tiếp `FROM learners ... LEFT JOIN guardians ...` cũ; thay bằng gọi `SELECT check_learner_career_consent_eligibility($1, $2, $3) AS eligibility` qua `getAppPool()`, chuyển tiếp `eligibility.approvedGuardianId ?? null` vào `record_consent(...)`.
4. **Phát hiện & vá lỗi phụ phát sinh khi test `shd_app` quay lại thi lượt 2 (`Scenario 2`):**
   - Trong quá trình kiểm thử 10 kịch bản dưới `shd_app LOGIN` thật, khi cùng visitor đã có bản ghi `leads` bắt đầu lượt thi tiếp theo qua `start_attempt()`, PostgreSQL trả lỗi `42501: permission denied for table leads` tại `UPDATE leads SET total_attempts_count = total_attempts_count + 1` do `0002` mới cấp `SELECT (id, learner_id, latest_attempt_id)` cho `shd_attempt_mgr` mà thiếu quyền `SELECT` cột `total_attempts_count`.
   - Migration `0045` bổ sung tối thiểu **`GRANT SELECT (total_attempts_count) ON public.leads TO "shd_attempt_mgr"`** (chỉ cho role nội bộ `NOLOGIN`, không mở cho connecting roles; thu hồi lại trong `0045.down.sql`).

### 2.2 Hotfix 02 — `start_audio_play()` Nguyên tử (Sửa `NULL + 1` & Chống Race Concurrency)
- Viết lại `public.start_audio_play(uuid, uuid, varchar)` (`SECURITY DEFINER`, `OWNER TO shd_attempt_mgr`, `SET search_path = pg_catalog, public`, `REVOKE ALL ... FROM PUBLIC`, `GRANT EXECUTE TO shd_app`) trong `0045` (giữ nguyên file `0003`):
  1. Khóa dòng lượt thi bằng `SELECT ... FROM public.exam_attempts ea ... FOR UPDATE OF ea` để tuần tự hóa toàn bộ các request đồng thời ngay ở lượt nghe đầu tiên (khi chưa có dòng `attempt_audio_plays`) và các lượt reload song song.
  2. Kiểm tra chặt trạng thái lượt thi phải là `'in_progress'` (`22000`) và `stimulus_id` phải thuộc đúng `version_id` của lượt thi (`42501`).
  3. Khóa dòng `attempt_audio_plays` (`FOR UPDATE OF aap` nếu đã tồn tại), trả nguyên trạng không trừ lượt nếu token phiên nghe vẫn còn hạn (`clock_timestamp() < v_cur_expires`).
  4. Kiểm tra giới hạn `GREATEST(COALESCE(v_max_plays, 2), 1)` → chặn với `AUDIO_LIMIT_EXCEEDED` (`22000`) khi đã chạm trần.
  5. Sử dụng `INSERT ... ON CONFLICT (attempt_id, stimulus_id) DO UPDATE SET play_count = COALESCE(public.attempt_audio_plays.play_count, 0) + 1`, loại bỏ hoàn toàn khả năng `NULL + 1` và overshoot khi bắn song song.

### 2.3 Least Privilege Schema `public` cho `shd_analytics_owner` & Công cụ Vận hành DB
- Trong PostgreSQL, `shd_migrator` cần `shd_analytics_owner` giữ `CREATE ON SCHEMA public` tạm thời lúc `0044` chạy `ALTER VIEW ... OWNER TO shd_analytics_owner`. Migration `0045` thu hồi triệt để **`REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner"`**, chỉ giữ `USAGE`, và `RAISE EXCEPTION` nếu quyền `CREATE` vẫn còn.
- Đồng bộ [bootstrap-roles.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/bootstrap-roles.mjs) và [01-init-databases-and-roles.sh](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/infra/postgres/init/01-init-databases-and-roles.sh) chuyển chủ sở hữu schema `public` sang `shd_migrator_owner` trước khi cấp/thu hồi quyền để tránh cảnh báo `no privileges could be revoked`; giữ `0045.down.sql` khôi phục `GRANT USAGE, CREATE` để chuỗi rollback `0045 -> 0044 -> 0043` hoạt động không lỗi.
- Cập nhật [check-drift.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-drift.mjs) với cờ `--require-0045` kiểm tra tự động `CREATE=false, USAGE=true` cho `shd_analytics_owner`, sự tồn tại của `check_learner_career_consent_eligibility` và mã `FOR UPDATE OF ea` + `COALESCE` trên `start_audio_play`.
- Cập nhật [verify-p2-db-views.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-db-views.mjs) để `--with-rollback-reapply` tự động nhận diện nếu `0045` đã áp dụng và thực thi rollback tuần tự đúng chiều ngược PostgreSQL (`0045.down -> 0044.down -> kiểm tra 0/6 views -> 0044.up -> kiểm tra 6/6 views -> 0045.up`).

---

## 3. Tóm tắt Kiểm định Sau Chỉnh sửa Cuối

Toàn bộ bằng chứng chi tiết từng kịch bản nằm tại [P2_DB_HOTFIX_TEST_EVIDENCE.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_HOTFIX_TEST_EVIDENCE.md):
- **Clean chain `0000`–`0045` (`setup-test-db.mjs --reset --seed-baseline-8`):** `47` migrations PASS, `13/13` roles PASS, `52/52` bảng, `17/17` views, `INV-34 PASS`, `INV-40 PASS`, `P2-DB-HOTFIX (0045) PASS`.
- **Rollback & Re-apply (`verify-p2-hotfix.mjs` & `verify-p2-db-views.mjs --with-rollback-reapply`):** `0045 -> 0044 -> 0045` và `0045 -> 0044 -> 0043 -> 0044 -> 0045` PASS 100%, toàn bộ 10 kịch bản Career Consent và concurrency `start_audio_play()` PASS dưới tài khoản `LOGIN` quyền tối thiểu (`shd_app`, `shd_staff_api`).
- **Database Integration (`SHD_RUN_DB_INTEGRATION=1`):** `2/2 PASS` thật trên `shd_test`.
- **Live Runtime E2E + Playwright (`verify-p2-runtime-flows.mjs`):** `@shd/web` Career Consent (`consentShdCareer = true`) đạt `HTTP 200` + unlock `HTTP 200` (`0` lỗi `42501`); `@shd/admin` đạt 5 vai trò login/scrypt, 25 request đồng thời, `teacher` zero-PII, `auditor` `403` ghi, 12 route UI + SQL→API→UI parity PASS.
- **Static & Build Gates:** `pnpm lint` (0 lỗi), `pnpm typecheck` (0 lỗi), `pnpm check:deps` (0 vi phạm / 153 modules), `pnpm test` (`46 passed | 1 skipped (47)` · `269 passed | 2 skipped (271)`; 2 test DB integration được chạy riêng với `SHD_RUN_DB_INTEGRATION=1` đạt `2/2 PASS`), `@shd/web` & `@shd/admin` build exit `0`, `pnpm check:secrets` (`762` tracked files) + kiểm tra file untracked = `0` vi phạm.
- **Neon `DATABASE_URL`:** Giữ nguyên `0043`, `52/52` bảng, `11/11` baseline views, `31 exams, 1678 questions, 1678 answer keys`.
