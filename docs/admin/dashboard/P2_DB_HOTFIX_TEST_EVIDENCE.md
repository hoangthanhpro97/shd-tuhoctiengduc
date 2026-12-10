# Bằng chứng Kiểm định `P2-DB-HOTFIX` (Migration `0045` Trên Docker `shd_test`)

- **Môi trường kiểm thử:** PostgreSQL 16 Docker cô lập (`127.0.0.1:5432/shd_test`), seed tổng hợp `8` đề thi / `298` câu hỏi / `298` đáp án (`0%` PII thật).
- **Danh tính kết nối kiểm chứng (`LOGIN` không sở hữu bảng):** Tạo ephemeral role kế thừa `shd_app` (`rolsuper = false`, `rolbypassrls = false`), `shd_staff_api`, `shd_readonly`, `shd_worker` và `PUBLIC` cho mọi kiểm thử hành vi.
- **Môi trường Neon vận hành (`ep-long-fog-biki7jic-pooler/shd-tuhoctiengduc`):** Chỉ chạy 2 lệnh read-only (`verify-seed.mjs`, `check-drift.mjs`), **0% thay đổi** (còn ở mốc `0043`).

---

## 1. Bảng Kết quả 10 Kịch bản Career Consent (Hotfix 01 Dưới `shd_app LOGIN`)

Nguồn thực thi: [verify-p2-hotfix.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-hotfix.mjs#L240-L380). Xác nhận ngay đầu test: `shd_app` bị chặn `SQLSTATE 42501` khi đọc trực tiếp `learners` và `guardians`.

| Kịch bản | Mô tả kiểm thử | Kết quả Thực tế (Dưới `shd_app LOGIN`) | Trạng thái |
| :--- | :--- | :--- | :--- |
| **1** | Người trưởng thành có Career Consent hợp lệ | `check_learner_career_consent_eligibility` trả `eligible=true, isUnder18=false, approvedGuardianId=null`; `record_consent(shd_career, 'granted')` thành công | **PASS** |
| **2** | Người trưởng thành không đồng ý Career Consent *(đồng thời test visitor quay lại lượt thi #2)* | Vá thêm `GRANT SELECT (total_attempts_count) ON leads TO shd_attempt_mgr` giúp `start_attempt()` lần 2 của visitor không còn lỗi `42501`; chỉ ghi `shd_education` (`0` dòng `shd_career`) | **PASS** |
| **3** | Dưới 18 tuổi chưa có xác nhận phụ huynh | `eligible=false, isUnder18=true, guardianApproved=false`; gọi thẳng `record_consent(shd_career, 'granted', NULL)` bị chặn `SQLSTATE 22000` | **PASS** |
| **4** | Dưới 18 tuổi đã có phụ huynh được `dpo` phê duyệt | Duyệt qua RPC `update_guardian_verification_status` bằng `shd_staff_api LOGIN` → `eligible=true, guardianApproved=true`; ghi `consents` kèm `given_by_guardian_id` | **PASS** |
| **5** | Consent `shd_career` đã thu hồi (`revoked`) | Sau `record_consent(..., 'revoked')`, `eligible=false, consentRevoked=true`; gọi lại `record_consent(..., 'granted')` bị chặn `SQLSTATE 22000` | **PASS** |
| **6** | Marketing opt-out qua DPO (`revoke_lead_marketing_consent`) | `eligible=false, marketingOptedOut=true`; `record_consent(shd_career, 'granted')` bị chặn `SQLSTATE 22000`, dịch vụ học tập không bị ảnh hưởng | **PASS** |
| **7** | OTP sai quá 3 lần & OTP hết hạn | Sai 3 lần khóa challenge (`ok=false`), nhập lại mã đúng bị chặn `SQLSTATE 22000`; challenge hết hạn bị chặn `SQLSTATE 22000` | **PASS** |
| **8** | Giả mạo `learner_id` không tồn tại hoặc của người khác | ID ngẫu nhiên và `learner_id` không khớp `attempt_id` đều bị chặn `SQLSTATE 42501 FORBIDDEN` | **PASS** |
| **9** | Gửi xác thực OTP trùng lặp / đồng thời (`Promise.allSettled` x4) | Tuần tự hóa: đúng `1` request thắng (`ok=true`) và `3` replay song song bị từ chối `SQLSTATE 22000` | **PASS** |
| **10** | Visitor `tokB` truy cập trái phép hồ sơ/attempt/consent/OTP của `tokA` | Cả `check_learner_career_consent_eligibility` (có/không `attempt_id`), `record_consent` trả `42501`; `get_verified_otp_learner` trả `22000` | **PASS** |

---

## 2. Kết quả Kiểm thử `start_audio_play()` Nguyên tử (Hotfix 02 Dưới `shd_app LOGIN`)

Nguồn thực thi: [verify-p2-hotfix.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-hotfix.mjs#L382-L445).

| Kiểm thử | Kịch bản & Tham số | Kết quả Thực tế | Trạng thái |
| :--- | :--- | :--- | :--- |
| **1. Truy cập chéo visitor** | `tokB` gọi `start_audio_play(audioAttempt, stim1, tokB)` | Bị từ chối **`SQLSTATE 42501`** | **PASS** |
| **2. Audio của đề thi khác** | `tokA` gọi `start_audio_play(audioAttempt, stimForeign, tokA)` | Bị từ chối **`SQLSTATE 42501`** | **PASS** |
| **3. 8 request đồng thời lượt nghe đầu** | `Promise.all` 8 cuộc gọi song song vào cùng `(attempt, stimulus)` chưa có row | **0 lỗi `NULL + 1`**, cả 8 cùng nhận `play_count = 1` và **chung đúng 1 `session_token_hash`** nhờ khóa `FOR UPDATE OF ea` + `ON CONFLICT` | **PASS** |
| **4. Retry / reload khi token còn hạn** | Gọi lại trong thời hạn 10 phút | Trả lại nguyên `play_count = 1` & token cũ (không trừ thêm lượt) | **PASS** |
| **5. 6 request đồng thời lượt nghe #2** | Cho token cũ hết hạn rồi bắn 6 request song song | Tuần tự hóa sạch `1 → 2` (cả 6 nhận `play_count = 2` và token mới đồng nhất; **0 overshoot lên 3**) | **PASS** |
| **6. Vượt ngưỡng trần lượt nghe (`audio_max_plays = 2`)** | Cho token #2 hết hạn rồi gọi tiếp | Bị chặn **`SQLSTATE 22000` (`AUDIO_LIMIT_EXCEEDED`)**; DB giữ nguyên `play_count = 2` | **PASS** |
| **7. Phát sau khi nộp bài (`submitted`)** | `submit_attempt()` xong gọi lại `start_audio_play` | Bị chặn **`SQLSTATE 22000`** | **PASS** |

---

## 3. Kiểm định `shd_analytics_owner`, Rollback/Re-apply, Runtime E2E & CI Gates

| Hạng mục Kiểm chứng | Lệnh thực thi | Kết quả Quan sát Thực tế |
| :--- | :--- | :--- |
| **Audit `shd_analytics_owner` sau `0045`** | `verify-p2-hotfix.mjs` (Section B) & `check-drift.mjs --test --require-0044 --require-0045` | `rolsuper=false, rolbypassrls=false, rolcreaterole=false, rolcreatedb=false, rolcanlogin=false`, `has_usage=true, has_create=false`; `shd_app` & `shd_staff_api` gọi `SET ROLE shd_analytics_owner` → **`42501`**; `6/6` Analytics Views vẫn đọc bình thường |
| **Rollback & Re-apply `0045`** | `verify-p2-hotfix.mjs` (Section A) | Rollback `0045.down.sql` → DB về `0044`, `CREATE` được khôi phục cho `shd_analytics_owner`, `check-drift --test --require-0044` PASS; Re-apply qua `migrate.mjs --test` → `0045` cài sạch, `check-drift --test --require-0044 --require-0045` PASS |
| **Rollback/Re-apply `0044` (`0045` cascading)** | `verify-p2-db-views.mjs --with-rollback-reapply` | Tự động cascade `0045.down -> 0044.down (0/6 views) -> 0044.up (6/6 views) -> 0045.up`; kiểm tra lại toàn bộ `LOGIN` roles `shd_staff_api`, `shd_readonly`, `PUBLIC`, `shd_app`, `shd_worker` → **PASS** |
| **Clean Setup `0000`–`0045`** | `node scripts/setup-test-db.mjs --reset --seed-baseline-8` | Chạy đủ `47` SQL files từ schema trắng, seed `8/298/298`, `verify-roles.mjs --test` `13/13` roles PASS, `check-drift.mjs --test --require-0044 --require-0045` PASS |
| **DB Integration Suite** | `SHD_RUN_DB_INTEGRATION=1 pnpm exec vitest run packages/db/tests/integration/database.integration.test.ts` | **`2/2 passed`** trên Docker `shd_test` (`TEST_DATABASE_URL` = `shd_migrator`, `DATABASE_URL` = `shd_app`) |
| **Live Runtime Web + Admin + Playwright** | `node scripts/verify-p2-runtime-flows.mjs` | `@shd/web`: visitor, attempt, `GET /attempts`, answers, `INSERT learning_events`, submit/grade Worker, **`consentShdCareer = true` → `HTTP 200` + `/unlock` → `HTTP 200`** (`0` lỗi `42501`). `@shd/admin`: login/scrypt 5 vai trò, 25 concurrent pool requests, `teacher` `conversion === null`, `auditor` `403`, `12/12` route UI + Playwright + logout `401` → **ALL PASS** |
| **Static CI Gates** | `pnpm lint` · `pnpm typecheck` · `pnpm check:deps` | `eslint` exit `0`; `tsc` toàn monorepo + Web + Admin exit `0`; `depcruise` (`153` modules, `296` deps) = `0` vi phạm |
| **Unit & Contract Suite** | `pnpm test` | `46 passed | 1 skipped (47)` files · `269 passed | 2 skipped (271)` tests (gồm `exam-ui-freeze-guard.test.ts` `9/9 PASS`, `p2-db-hotfixes.test.ts` `1/1 PASS`, `p2-db-views.test.ts` `2/2 PASS`, `wp05-sec04-sec05.test.tsx` `3/3 PASS`; 2 test skip ở default là `database.integration.test.ts` đã pass riêng với `SHD_RUN_DB_INTEGRATION=1`) |
| **Production Builds** | `pnpm --filter @shd/web build` · `pnpm --filter @shd/admin build` | Cả 2 build nối tiếp exit `0` |
| **Secrets & Freeze Check** | `pnpm check:secrets` + quét file untracked + `git diff` | `check:secrets` quét `762` tracked files = `0` vi phạm; các tệp untracked (`0045_*.sql`, `p2-db-hotfixes.test.ts`, `verify-p2-hotfix.mjs`, reports) `0` secret; `7` tệp phòng thi đóng băng không đổi |
| **Neon DB Zero-Touch** | `node scripts/verify-seed.mjs` · `node scripts/check-drift.mjs` | `Seed parity passed: 31 exams, 1678 questions, 1678 answer keys`; `check-drift.mjs`: `52/52` bảng, `11/11` baseline views (`0044`/`0045` chưa áp dụng), `INV-34 PASS`, `INV-40 PASS` |
