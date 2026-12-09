# Ánh xạ Nguồn Dữ liệu, Kết quả Kiểm toán Neon DB & Đặc tả Event Tracking

- **Mục tiêu tài liệu:** Ghi lại kết quả kiểm toán trực tiếp trên mã nguồn (`apps/web`, `apps/admin`, `packages/db`) và kết nối đọc-chỉ (`BEGIN READ ONLY ... ROLLBACK`) trên Neon PostgreSQL tính tới commit `05038cda`, đồng thời ánh xạ toàn bộ bảng/Security View cho Dashboard `M01` và thiết kế mở rộng telemetry ở Phase 3 mà **không tạo hệ thống tracking trùng lặp**.

---

## 1. Kết quả Kiểm toán Thực tế Độ bao phủ Dữ liệu (Codebase + Live Neon DB)

### 1.1. Bốn Phát hiện Gốc từ Mã nguồn & PostgreSQL (`INV-01` Audit)

| Hạng mục kiểm toán | Hiện trạng thực tế quan sát được | Tác động trực tiếp tới Dashboard |
| :--- | :--- | :--- |
| **1. Bảng `learning_events` chưa có Producer nào** | Qua quét toàn bộ `.ts/.tsx/.sql` trong `apps/` & `packages/`: **0 nơi gọi `INSERT INTO learning_events`**. Chỉ có hàm `anonymize_learner()` + trigger `trg_learning_events_append_only` và query `SELECT` trong `apps/admin/lib/server/students-service.ts`. Thực tế trên Neon DB: **`0` dòng** (`total_rows = 0`). | Toàn bộ chỉ số sử dụng 7 chế độ học (`Schreiben`, `Sprechen`, `Diktat`, `Shadowing`), lượt xem bài học/CTA/Banner và Retention Cohort D1/D7/D30 hiện **`NEED_TRACKING`** (bắt buộc hiển thị `N/A`). |
| **2. Hàm `start_audio_play` & `enter_section` bị bỏ ngỏ** | Hai hàm `SECURITY DEFINER` (`0003_security_definer_functions.sql`) đã được cấp `GRANT EXECUTE ... TO shd_app`, nhưng **không được gọi từ bất kỳ route/component nào trong `apps/web`**. Trên Neon DB: `attempt_audio_plays` = **`0` dòng**, `attempt_section_timers` = **`0` dòng**. | Chưa đo được số lượt nghe Audio, tỷ lệ replay và thời gian thực tế mỗi `Teil`/section; hiện phải xếp **`NEED_TRACKING`** hoặc fallback tổng thời gian làm bài. |
| **3. `attempt_answers` không lưu `time_spent_seconds`** | Hàm `save_attempt_answer` nhận tham số `p_time_spent_seconds`, kiểm tra `>= 0` rồi **không ghi vào đâu** vì bảng `attempt_answers` chỉ có cột `id, attempt_id, question_id, selected_option_label, is_flagged, revision, answered_at`. Trên Neon DB: `attempt_answers` có `2` dòng (`0` flagged). | `Time-on-Question` (`EN-04`) hiện **`NEED_TRACKING`**; cần lưu qua `learning_events` hoặc bổ sung cột `time_spent_seconds` (migration additive sau R1). |
| **4. Khoảng trống `audio_asset_id` & `file_size_bytes` ở dữ liệu seed** | `learning_lessons` có `32` bài `published` (11 `diktat` B1, 9 `sprechen` B1, 8 `schreiben` B1/B2, 2 `hoeren` A2/B1, 2 `lesen` A1/B1), nhưng **`0/32` bài gắn `audio_asset_id`** (link audio nằm trong `payload` JSONB). `assets` có `117` bản ghi `audio_mp3` (`verified`) nhưng **`total_bytes = 0`** (`file_size_bytes` đang `NULL`/`0` do seed). | Hai chỉ số dung lượng lưu trữ R2 (`OP-05`) và khớp nối bài học–audio (`CT-07`) phải gán trạng thái **`PARTIAL`**, hiển thị cảnh báo thiếu metadata byte thay vì báo `0 MB`. |

### 1.2. Snapshot Dữ liệu Thực tế trên Neon PostgreSQL (Truy vấn `BEGIN READ ONLY`)

| Bảng / Security View | Số bản ghi thực tế | Chi tiết quan sát được phục vụ thiết kế trung thực |
| :--- | :---: | :--- |
| `exams` / `exam_versions` (`published`) / `questions` | `31` / `31` / `1.678` | Mục tiêu Proposal: `47` đề (`31/47`). Hiện có `116` audio `stimuli`. |
| `admin_exam_drafts` | `2` | `draft`: `1` (tồn `>48h`), `ai_checked`: `1` (tồn `>48h`). |
| `learning_lessons` | `32` | Toàn bộ `32/32` ở trạng thái `published`, `with_audio = 0` (`audio_asset_id` đều `NULL`). |
| `assets` | `117` (`audio_mp3`) | `117` bản ghi `verified`, `total_bytes = "0"`. (`117` asset vs `116` audio `stimuli`). |
| `visitors` | `9` | `1/9` visitor có `last_active_at::date > first_seen_at::date` (`2026-11-30` → `2026-12-08`). |
| `exam_attempts` | `9` (`4` visitors) | `exam/all/submitted`: `5` (`1` visitor — **thiếu `results`**!), `exam/all/graded`: `1`, `exam/all/in_progress`: `1`, `exam/hoeren/in_progress`: `1`, `exam/lesen/graded`: `1` (`learner_id` đã gắn, `avg_duration_min = 0.14`). |
| `result_section_scores` | `14` | `Hoeren`: `4` (`avg = 0.0%`); `Lesen`: `10` (`avg = 1.7%`). Minh chứng rõ cần cảnh báo cỡ mẫu nhỏ `< 10` ở `Smart Insights` và `< 5` ở Top câu sai. |
| `v_staff_learners` | `4` | Cả `4` đều `university`, `is_under_18 = false`, `learning_goal_code = NULL`, `target_level_code = NULL`, `otp_verified_cnt = 1`. |
| `leads` & `lead_signals` | `1` / `0` | `1` lead (`lifecycle_group = 'unclassified'`, `lifecycle_tier = 'warm'`, `exam_timeline = '1_3m'`, `opt_out_cnt = 0`). `lead_signals`: `0` dòng. |
| `consents`, `guardians`, `data_requests` | `5` / `0` / `0` | `5` bản ghi consent trong DB (`v_masked_consents` chỉ đọc). |
| `crm_links` / `crm_outbox` / `crm_inbound_events` | `1` / `0` / `0` | `1` bản ghi `crm_links` cũ dạng `OC-DEMO-E131A3F8` (bị loại khỏi `crmConfirmedCount` theo `QH-01`). |
| `gift_codes`, `site_settings`, `staff_users` | `4`, `2`, `5` | `5` nhân sự active (`admin`, `teacher`, `advisor`, `dpo`, `auditor`). |
| `admin_audit_logs` / `audit_logs` | `87` / `0` | `ADMIN_LOGIN: 50`, `STAFF_LOGOUT: 10`, `VIEW_LEAD_PHONE: 8`, `UPDATE_SITE_SETTING: 6`, `SYNC_LEAD_CRM: 4`, `AI_CHECK_EXAM_DRAFT: 3`, `CREATE_EXAM_DRAFT: 2`, `CREATE_GIFT_CODE: 1`, `PUBLISH_EXAM_DRAFT: 1`, `CREATE_LESSON: 1`, `APPROVE_EXAM_DRAFT: 1`. |

---

## 2. Ánh xạ Toàn bộ Bảng & Security Barrier Views (52 Bảng + 11 Views)

Hệ thống hiện có **52 bảng nghiệp vụ** (cộng `__shd_migrations`) và **11 Security Views**. Dashboard `M01` truy vấn theo phân nhóm sau:

### 2.1. Quyền `shd_staff_api` Hiện tại & Khoảng trống Least-Privilege (`SEC-06`)

Kiểm tra thực tế từ `information_schema.role_table_grants` sau migration `0043`:
- **Đã an toàn (`INV-40` & `INV-34` PASS):** `shd_staff_api` **KHÔNG có** `SELECT` trên `learners` hay `guardians`, và **KHÔNG có** `INSERT/UPDATE/DELETE` trực tiếp trên 14 bảng bảo mật (`visitors`, `exam_attempts`, `attempt_section_timers`, `attempt_answers`, `attempt_audio_plays`, `attempt_entitlements`, `learners`, `guardians`, `otp_challenges`, `consents`, `leads`, `lead_signals`, `content_reviews`, `idempotency_keys`).
- **Khoảng trống quyền `SELECT` khi chuyển `DATABASE_URL` Production từ Owner sang `shd_staff_api`:**
  - Các bảng/view hiện đang là **`NONE` với `shd_staff_api`**: `visitors`, `learning_events`, `attempt_audio_plays`, `attempt_entitlements`, `audit_logs`, `crm_inbound_events`.
  - Bảng `v_masked_leads` (tạo từ `0005`) chưa có 6 cột mới từ migration `0041` (`lifecycle_group`, `lifecycle_tier`, `expected_graduation_year`, `has_relatives_in_germany`, `tier_updated_at`, `marketing_opt_out_at`) — hiện API đọc qua `SELECT` trên `leads` (vốn chỉ chứa `learner_id`, không chứa phone/email/name).

**Kế hoạch bổ sung View & Grant an toàn (Migration `0044` dự kiến trước khi Production dùng role `shd_staff_api`):**
1. Tạo Security Barrier View **`v_staff_visitors`** (`SELECT id, first_seen_at, last_active_at FROM visitors` — **cắt bỏ hoàn toàn** `visitor_token_hash`, `user_agent`, `ip_hash`), cấp `GRANT SELECT ON v_staff_visitors TO shd_staff_api`.
2. Tạo Security Barrier View **`v_staff_learning_events`** (bảo đảm ẩn mọi key nhạy cảm nếu có, chỉ xuất `id, attempt_id, visitor_id, event_name, event_payload, created_at`), cấp `GRANT SELECT` cho `shd_staff_api`.
3. Cấp `GRANT SELECT ON TABLE attempt_audio_plays, attempt_entitlements, audit_logs, crm_inbound_events TO shd_staff_api` (giữ nguyên zero write!).
4. Tạo/cập nhật view **`v_staff_leads_analytics`** hoặc bổ sung cột `0041` vào view bảo mật phục vụ `leads` & Dashboard `M01` (nếu siết tiếp `REVOKE SELECT ON leads` ở R2).

### 2.2. Bảng Ánh xạ Nguồn Dữ liệu theo 7 Khu vực

| Khu vực `M01` | Nguồn đọc chuẩn hóa cho `apps/admin` | Cột/Trường trọng tâm | Quy tắc bảo mật PII & Demo |
| :--- | :--- | :--- | :--- |
| `01. Executive` | `exam_attempts`, `results`, `v_staff_learners`, `leads`, `v_masked_consents`, `v_masked_guardians`, `crm_outbox`, `admin_exam_drafts`, `exams`, `assets` | `started_at`, `submitted_at`, `status`, `percentage`, `passing_percentage_snapshot`, `lifecycle_tier`, `marketing_opt_out_at` | Tách biệt `admin_demo_leads`; `teacher` nhận `conversion: null`. |
| `02. Learners` | `v_staff_learners`, `v_staff_visitors` *(hiện dùng `visitors` khi owner / cần view cho `shd_staff_api`)*, `exam_attempts` | `id`, `age_group`, `is_under_18`, `phone_verified_at`, `learning_goal_code`, `target_level_code`, `created_at`, `anonymized_at`, `first_seen_at`, `last_active_at` | **Cấm đọc trực tiếp `learners`**. Trong chế độ `teacher`, ẩn `full_name`, `email`, `phone_masked`. Lọc `anonymized_at IS NULL` khi đếm học viên active (báo cáo riêng số `anonymized`). |
| `03. Engagement` | `exam_attempts`, `attempt_answers`, `attempt_section_timers`, `attempt_audio_plays`, `attempt_entitlements`, `learning_events` | `mode`, `section_filter`, `started_at`, `submitted_at`, `is_flagged`, `play_count`, `duration_seconds`, `event_name`, `event_payload`, `created_at` | Toàn bộ mốc giờ quy đổi `AT TIME ZONE 'Asia/Ho_Chi_Minh'`. |
| `04. Academic` | `results`, `result_section_scores`, `result_item_scores` (hoặc `v_attempt_item_scores`), `exams`, `exam_versions`, `exam_standards`, `levels`, `sections`, `skills`, `questions` | `percentage`, `passing_percentage_snapshot`, `benchmark_status_code`, `score`, `max_score`, `is_correct`, `part_number`, `question_order` | **Cấm đọc `answer_keys`** cho hiển thị Dashboard/Student/Teacher UI; giữ nguyên ngưỡng `n < 5` cho Top câu sai. |
| `05. Content` | `exams`, `exam_versions`, `admin_exam_drafts`, `content_reviews`, `learning_lessons`, `assets`, `stimuli`, `exam_standards`, `levels` | `workflow_status`, `ai_check_report`, `review_status`, `lesson_type`, `level_code`, `status`, `audio_asset_id`, `asset_type`, `upload_status`, `file_size_bytes` | Chỉ `admin` / `teacher` / `auditor` xem. |
| `06. Growth` | `leads`, `lead_signals`, `persona_types`, `learning_goals`, `v_masked_consents`, `consent_texts`, `consent_purposes`, `v_masked_guardians`, `crm_outbox`, `crm_links`, `crm_inbound_events`, `admin_demo_leads` | `lifecycle_group`, `lifecycle_tier`, `exam_timeline`, `marketing_opt_out_at`, `action`, `consent_purposes.code`, `verification_status`, `one_center_student_id`, `crm_outbox.status` | `crm_links` có `one_center_student_id LIKE 'OC-DEMO-%'` bị loại 100%; `admin_demo_leads` bị loại 100% ở Production và tách nhãn ở Demo. |
| `07. Operations` | `admin_audit_logs`, `audit_logs`, `data_requests`, `crm_outbox`, `assets`, `gift_codes`, `site_settings`, `staff_users`, `staff_sessions` | `action`, `actor_role`, `target_type`, `created_at`, `request_type`, `status`, `used_count`, `max_uses`, `expires_at`, `revoked_at` | `metadata` của `admin_audit_logs` phải bảo đảm không chứa SĐT thô hay mật khẩu. |

---

## 3. Thiết kế Lớp Learning Event Tracking cho Phase 3 (Không tạo Hệ thống Trùng lặp)

Thay vì tạo bảng analytics thứ hai hay cài tracker bên thứ ba gửi PII ra ngoài, toàn bộ hành vi học tập trên `apps/web` dùng **duy nhất bảng `learning_events`** sẵn có (`id, attempt_id, visitor_id, event_name, event_payload, created_at`), vốn đã có chỉ mục `idx_learning_events_visitor_created` (migration `0040`), cơ chế chống sửa/xóa `trg_learning_events_append_only` (`0004`) và hàm ẩn danh `anonymize_learner()` (`0003`).

### 3.1. Kiến trúc Ghi nhận An toàn (`POST /api/v1/events`) & Bảo vệ 7 File Phòng thi Đóng băng

1. **Nguyên tắc khóa cứng 7 file UI phòng thi (`exam-ui-freeze-guard.test.ts`):**
   - Các sự kiện vòng đời bài thi (**`exam_attempt_started`, `exam_attempt_submitted`, `exam_attempt_timed_out`, `solution_unlocked`, `audio_play_requested`**) được **phát ngay ở tầng server** bên trong các API route của `apps/web` (`apps/web/app/api/v1/attempts/route.ts`, `.../submit/route.ts`, `.../unlock/route.ts`, `.../media/stream/route.ts`) hoặc trực tiếp trong hàm PostgreSQL `SECURITY DEFINER`.
   - **Hệ quả:** **0 dòng code bị thay đổi trong 7 file phòng thi đóng băng** (`ExamWorkspace.tsx`, `ReadingPassagePane.tsx`, `ListeningAudioPane.tsx`, `DiktatWorkspace.tsx`, 2 file `QuestionRenderer.tsx`, `ExamBottomPagination.tsx`) — bài test SHA-256 luôn đạt `9/9 PASS`.
2. **Beacon cho các trang luyện tập & nội dung công khai (không đóng băng):**
   - Xây dựng 1 endpoint hợp nhất `POST /api/v1/events` (gọi hàm `record_learning_event` `SECURITY DEFINER`, xác thực bằng visitor session cookie đã có của `apps/web` hoặc anonymous visitor cookie `HttpOnly` mới).
   - Kích hoạt trên các component ngoài danh sách đóng băng: `LearningCatalog`, `LearningDetail`, `WritingWorkspace`, `SpeakingPracticeWorkspace`, `TopAnnouncementBar`, `FloatingSupportBar`, `SiteHeader`, `/tai-khoan`, `/ket-qua/[attemptId]`.
3. **Nối lại hàm SQL sẵn có bị bỏ ngỏ:**
   - Khi `/api/v1/media/stream` phục vụ audio gắn với `attemptId` & `stimulusId`, gọi RPC `start_audio_play` để lấp đầy `attempt_audio_plays`.
   - Khi client chuyển sang section tiếp theo qua API timer `/api/v1/attempts/[id]`, ghi `enter_section` vào `attempt_section_timers`.
   - Gỡ bỏ khoảng trống `time_spent_seconds`: bổ sung cột `time_spent_seconds` (nullable `integer`) vào `attempt_answers` trong migration Phase 3 và cập nhật `save_attempt_answer` lưu giá trị hợp lệ (không phá signature RPC cũ).

### 3.2. Từ điển 15 Sự kiện Chuẩn Hóa (`learning_events.event_name`)

| Mã `event_name` | Nhóm | Nơi phát (Server / Non-frozen Client) | Các trường cho phép trong `event_payload` (JSONB) |
| :--- | :--- | :--- | :--- |
| `page_session_started` | Retention | `apps/web` public wrapper (`(public)/layout.tsx`) | `{ pathGroup, standardCode?, levelCode?, deviceClass }` |
| `exam_catalog_filtered` | Discovery | Trang `/de-thi/**`, `/hoc-tap` | `{ standardCode?, levelCode?, skillCode? }` |
| `exam_attempt_started` | Exam | Server `POST /api/v1/attempts` | `{ examId, versionId, examSlug, standardCode, levelCode, mode, sectionFilter }` |
| `exam_section_entered` | Exam | Server `enter_section` | `{ examId, sectionId, skillCode, sectionOrder }` |
| `exam_attempt_submitted` | Exam | Server `POST /api/v1/attempts/[id]/submit` | `{ examId, versionId, submissionType, durationSec, answeredCount, flaggedCount }` |
| `exam_attempt_abandoned` | Exam | Server cron/lazy expiry check | `{ examId, versionId, sectionFilter, elapsedSec }` |
| `solution_unlocked` | Exam | Server `POST /api/v1/attempts/[id]/unlock` | `{ examId, attemptId, unlockSource }` |
| `audio_play_started` | Audio | Server `/api/v1/media/stream` (`start_audio_play`) | `{ assetId, lessonSlug?, examId?, stimulusId?, durationSec? }` |
| `audio_play_completed` | Audio | Non-frozen player callback (`LearningDetail`, etc.) | `{ assetId, lessonSlug?, listenedSec, completionPct }` |
| `lesson_viewed` | Practice | Non-frozen `LearningDetail`, `/bai-mau-*` | `{ lessonId, slug, lessonType, levelCode, standardCode? }` |
| `lesson_completed` | Practice | Non-frozen `LearningDetail`, `Diktat`, `Writing`, `Speaking` | `{ lessonId, slug, lessonType, levelCode, timeSpentSec }` |
| `diktat_sentence_checked` | Practice | Wrapper ngoài `chep-chinh-ta/[slug]` hoặc API check | `{ lessonSlug, levelCode, sentenceIndex, matchPct }` |
| `shadowing_recording_completed` | Practice | Non-frozen `SpeakingPracticeWorkspace` | `{ lessonSlug, levelCode, durationSec }` |
| `cta_clicked` | Growth | `TopAnnouncementBar`, `FloatingSupportBar`, `HomePage` | `{ campaignKey, trackingEvent, targetPath, slot }` |
| `lead_gate_viewed` | Growth | `LeadGateModal.tsx` (chỉ sự kiện mở form, 0 PII) | `{ attemptId, examSlug, contextMode }` |

### 3.3. Bộ lọc Chống rò rỉ PII (Allowlist & Blocklist Cứng trong Zod + SQL)
- **Từ chối thẳng `400 Bad Request`** ở `POST /api/v1/events` và kiểm tra constraint ở SQL nếu `event_payload` chứa bất kỳ khóa bị cấm nào:
  - **Cấm PII:** `phone`, `phoneNumber`, `email`, `fullName`, `name`, `otp`, `otpCode`, `birthYear`, `guardianPhone`, `guardianName`, `ip`, `userAgent`.
  - **Cấm đáp án thi:** `answerKey`, `correctOption`, `selectedOption`, `selectedText`, `transcriptAnswer`.
- Giới hạn kích thước `event_payload <= 2 KB`, tối đa `60` sự kiện / phút / `visitor_id` (chống spam ghi phình DB).
